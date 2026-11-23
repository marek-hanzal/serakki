// long-file: 597 lines; lowers authored Conditions and Outcomes into Config-owned program, probe and operand tables.
#include "skb3-value/schema/value.hpp"
#include "config/config_builder.hpp"
#include "query/fn/read.hpp"
#include "selector/fn/read.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "atmosphere/schema/definition.hpp"
#include "atmosphere/schema/phase.hpp"
#include "error/failure.hpp"
#include "clock/constant/day_ms.hpp"
#include "clock/fn/admit.hpp"
#include "clock/schema/clock.hpp"
#include "counter/fn/admit.hpp"
#include "counter/schema/value.hpp"
#include "kernel/types.hpp"
#include "playlist/schema/catalog.hpp"
#include "uid/schema/uid.hpp"
#include "definition/schema/def_ref.hpp"
#include "query/schema/query.hpp"
#include "query/schema/reach.hpp"
#include "selector/schema/kind.hpp"
#include "selector/schema/selector.hpp"

#include <algorithm>
#include <stdexcept>
#include <cstdint>
#include <exception>
#include <expected>
#include <optional>
#include <span>
#include <string>
#include <string_view>
#include <unordered_set>
#include <utility>
#include <variant>
#include <vector>

namespace neon {

using serakki::skb3::value::Value;

using serakki::uid::Uid;

namespace {

struct SyntaxErr final : std::exception {};

/* Playlist admission failures cross the catches for deferred operands. */
struct InvalidPlaylistUid {};

[[noreturn]] void syntax_err() { throw SyntaxErr{}; }

[[noreturn]] void bad_condition(const char *message = "Invalid Condition operand.") {
    throw Failure(WireErrorCode::invalid_message, message);
}

} // namespace

CondProgram ConfigBuilder::compile_condition(DefIdx owner_item, Value cond_val) {
    CondProgram prog;
    prog.uid = read_uid(cond_val.at("uid"));
    prog.owner_item = owner_item;
    prog.code.begin = static_cast<std::uint32_t>(out.cond_code_.size());
    prog.probes.begin = static_cast<std::uint32_t>(out.cond_probes_.size());
    prog.prereqs.begin = static_cast<std::uint32_t>(out.cond_prereqs_.size());

    struct Frame {
        Value node;
        Uid group_uid = 0;
        std::uint32_t rule_index = kNoDef;
        std::uint32_t depth = 0;
        bool inverted = false;
        std::optional<std::uint32_t> head;
        std::uint32_t next_child = 0;
        Uid child_group_uid = 0;
        Value children_arr{};
    };

    std::vector<Frame> stack;
    stack.push_back(Frame{cond_val.at("root"), 0, 0, 0, false, {}, 0, 0, {}});
    std::uint32_t last_hint = kNoDef;

    while (!stack.empty()) {
        auto &f = stack.back();
        if (f.head) {
            if (f.next_child < f.children_arr.size()) {
                const std::uint32_t cidx = f.next_child++;
                const Value child = f.children_arr.elem(cidx);
                stack.push_back(Frame{child, f.child_group_uid, cidx, f.depth + 1, f.inverted, {}, 0, 0, {}});
            } else {
                auto &head_ins = out.cond_code_[*f.head];
                head_ins.end = static_cast<std::uint32_t>(out.cond_code_.size());
                if (last_hint != kNoDef && last_hint > *f.head) head_ins.last_hint = last_hint;
                stack.pop_back();
            }
            continue;
        }

        const Value node = f.node;
        const Uid grp = f.group_uid;
        const std::uint32_t ridx = f.rule_index;
        const auto instr = static_cast<std::uint32_t>(out.cond_code_.size());

        if (!node.is_object()) bad_condition();
        const auto kind = node.at("type").as_string();
        const bool inv = f.inverted != node.flag("not", false);

        if (kind == "group") {
            const Uid guid = read_uid(node.at("uid"));
            rule_group_uids.push_back(guid);
            const Value ch = node.at("children");
            if (!ch.is_array()) bad_condition();
            if (ch.size() == 0) bad_condition("Condition group must have at least one child.");
            const auto op_s = node.at("operator").as_string();
            if (op_s != "and" && op_s != "or") bad_condition();
            CondInstr head{};
            head.op = ((op_s == "and") != inv) ? CondOp::group_and : CondOp::group_or;
            out.cond_code_.push_back(head);
            f.head = instr;
            f.child_group_uid = guid;
            f.children_arr = ch;
            f.next_child = 0;
            f.inverted = inv;
            prog.stack_depth = std::max(prog.stack_depth, f.depth + 1);
            continue;
        }

        CondInstr ins{};
        ins.inverted = inv;
        ins.has_hint = node.flag("hasHint", false);
        ins.group_uid = grp;
        ins.rule_index = ridx;
        ins.end = instr + 1;

        const auto op_idx = static_cast<std::uint32_t>(out.cond_operands_.size());
        CondOperand operand{};

        if (kind == "has-counter") {
            ins.op = CondOp::has_counter;
            const DefRef cref = ref_counter(read_uid(node.at("counterUid")));
            if (!cref.found()) bad_condition("Condition Counter definition is missing.");
            operand = HasCounterOp{cref};
            out.cond_probes_.push_back({ProbeKind::counter, cref.uid, grp, ridx});
        } else if (kind == "counter") {
            ins.op = CondOp::counter_range;
            const DefRef cref = ref_counter(read_uid(node.at("counterUid")));
            if (!cref.found()) bad_condition("Condition Counter definition is missing.");
            CounterRangeOp cr{};
            cr.counter = cref;
            if (const auto mn = node.find("min")) {
                const auto mv = serakki::counter::admit(mn->as_integer());
                if (!mv) bad_condition();
                cr.min_v = *mv;
            }
            if (const auto mx = node.find("max")) {
                const auto mv = serakki::counter::admit(mx->as_integer());
                if (!mv) bad_condition();
                cr.max_v = *mv;
            }
            if (!cr.min_v && !cr.max_v) bad_condition();
            if (cr.min_v && cr.max_v && cr.max_v->units < cr.min_v->units) bad_condition();
            cr.min_inc = node.flag("minInclusive", true);
            cr.max_inc = node.flag("maxInclusive", true);
            operand = cr;
            out.cond_probes_.push_back({ProbeKind::counter, cref.uid, grp, ridx});
            out.cond_prereqs_.push_back({cref, instr});
            if (cref.idx < 64) {
                prog.prereq_mask64 |= (std::uint64_t{1} << cref.idx);
            } else {
                prog.prereq_all_under64 = false;
            }
        } else if (kind == "time") {
            ins.op = CondOp::clock_range;
            const auto mn = serakki::clock::admit(node.at("min").as_integer());
            const auto mx = serakki::clock::admit(node.at("max").as_integer());
            if (!mn || !mx) bad_condition();
            operand = ClockRangeOp{*mn, *mx};
        } else if (kind == "range") {
            ins.op = CondOp::pop_range;
            const auto query = serakki::query::read(node.at("query"), *this, true);
            if (query.selector.kind != serakki::selector::Kind::any && !query.selector.target.found())
                bad_condition("Condition range selector definition is missing.");
            PopRangeOp pr{};
            pr.query = query;
            if (const auto mn = node.find("min")) pr.min_c = read_u64(*mn);
            if (const auto mx = node.find("max")) pr.max_c = read_u64(*mx);
            if (!pr.min_c && !pr.max_c) bad_condition();
            if (pr.min_c && pr.max_c && *pr.max_c < *pr.min_c) bad_condition();
            operand = pr;
            if (query.reach != serakki::query::Reach::world)
                out.cond_probes_.push_back({.kind = ProbeKind::origin, .group_uid = grp, .rule_index = ridx});
        } else if (kind == "pattern") {
            ins.op = CondOp::pattern;
            const Value cells = node.at("cells");
            if (!cells.is_array() || cells.size() == 0 || cells.size() > 8) bad_condition();
            PatternOp pop{};
            pop.cells.begin = static_cast<std::uint32_t>(out.pattern_cells_.size());
            pop.occupancy_only = true;
            std::uint16_t seen_mask = 0;
            out.cond_probes_.push_back({.kind = ProbeKind::origin, .group_uid = grp, .rule_index = ridx});
            for (const auto cv : cells) {
                const auto dx = cv.at("dx").as_integer();
                const auto dy = cv.at("dy").as_integer();
                if (dx < -1 || dx > 1 || dy < -1 || dy > 1 || (dx == 0 && dy == 0)) bad_condition();
                const unsigned bit = static_cast<unsigned>((dy + 1) * 3 + (dx + 1));
                if (seen_mask & (std::uint16_t{1} << bit)) bad_condition();
                seen_mask |= static_cast<std::uint16_t>(std::uint16_t{1} << bit);
                PatternCell pc{};
                pc.dx = static_cast<std::int8_t>(dx);
                pc.dy = static_cast<std::int8_t>(dy);
                const Value ex = cv.at("expect");
                if (ex.is_string() && ex.as_string() == "empty") {
                    pc.expect_empty = true;
                    pop.occ_empty_mask |= static_cast<std::uint16_t>(std::uint16_t{1} << bit);
                } else {
                    pc.selector = serakki::selector::read(ex, *this);
                    if (pc.selector.kind == serakki::selector::Kind::any) {
                        pop.occ_req_mask |= static_cast<std::uint16_t>(std::uint16_t{1} << bit);
                    } else {
                        pop.occupancy_only = false;
                        if (!pc.selector.target.found())
                            bad_condition("Condition pattern selector definition is missing.");
                    }
                }
                out.pattern_cells_.push_back(pc);
            }
            pop.cells.count = static_cast<std::uint32_t>(out.pattern_cells_.size()) - pop.cells.begin;
            operand = pop;
        } else if (kind == "in-space") {
            ins.op = CondOp::in_space;
            const DefRef sref = ref_space(read_uid(node.at("spaceUid")));
            if (!sref.found()) bad_condition("Condition Space definition is missing.");
            operand = InSpaceOp{sref};
            out.cond_probes_.push_back({.kind = ProbeKind::origin, .group_uid = grp, .rule_index = ridx});
        } else if (kind == "atmosphere-phase") {
            ins.op = CondOp::atmo_phase;
            AtmoPhaseOp aop{};
            const Value spv = node.at("space");
            const auto spt = spv.at("type").as_string();
            if (spt == "origin") {
                out.cond_probes_.push_back({.kind = ProbeKind::origin, .group_uid = grp, .rule_index = ridx});
            } else if (spt == "space") {
                aop.named_space = ref_space(read_uid(spv.at("spaceUid")));
                if (!aop.named_space.found()) bad_condition("Condition Space definition is missing.");
            } else {
                bad_condition();
            }
            aop.atmosphere = ref_atmo(read_uid(node.at("atmosphereUid")));
            if (!aop.atmosphere.found()) bad_condition("Condition Atmosphere definition is missing.");
            const Uid phase_uid = read_opt_uid(node, "phaseUid", true);
            if (phase_uid) {
                const auto &phases = out.atmospheres_[aop.atmosphere.idx].phases;
                const auto phase = std::ranges::find(phases, phase_uid, &serakki::atmosphere::Phase::uid);
                if (phase == phases.end()) bad_condition("Condition phase must belong to its Atmosphere.");
                aop.phase = {phase_uid, static_cast<DefIdx>(phase - phases.begin())};
            }
            operand = aop;
        } else {
            bad_condition();
        }

        ins.operand = op_idx;
        out.cond_operands_.push_back(operand);
        out.cond_code_.push_back(ins);
        if (ins.has_hint) last_hint = instr;
        stack.pop_back();
    }

    prog.code.count = static_cast<std::uint32_t>(out.cond_code_.size()) - prog.code.begin;
    prog.probes.count = static_cast<std::uint32_t>(out.cond_probes_.size()) - prog.probes.begin;
    prog.prereqs.count = static_cast<std::uint32_t>(out.cond_prereqs_.size()) - prog.prereqs.begin;
    return prog;
}

std::uint32_t ConfigBuilder::compile_outcome(Value plan_val, OutcomeOwner owner, DefIdx owner_item) try {
    const bool strict = owner == OutcomeOwner::interval;
    auto outcome_operand = [strict](const auto &read) -> Compiled<decltype(read())> {
        try {
            return read();
        } catch (const Failure &) {
            if (strict) throw;
        } catch (const SyntaxErr &) {
        } catch (const std::invalid_argument &) {
        }
        if (strict) throw Failure(WireErrorCode::invalid_message, "Invalid Interval Outcome value.");
        return std::unexpected{DeferredFault{"Invalid functional Outcome value."}};
    };
    auto checked_reference = [strict](DefRef ref) {
        if (strict && ref.uid != 0 && !ref.found()) syntax_err();
        return ref;
    };
    auto read_gate = [&](Value v, bool present) -> Compiled<DefRef> {
        return outcome_operand([&] {
            if (!present) return DefRef{};
            const Uid uid = read_opt_uid(v, "available");
            return checked_reference(strict ? DefRef{uid, out.find_condition(owner_item, uid)} : ref_cond(uid));
        });
    };

    auto read_dest = [&](Value v, bool drop) -> DestSpec {
        if (v.is_string() && v.as_string() == "previous") return {DestKind::previous, OwnerRole::self, DefRef{}};
        const DefRef nav_sp = !drop ? checked_reference(ref_space(read_uid(v.at("spaceUid")))) : DefRef{};
        const auto kind = v.at("type").as_string();
        if (drop && kind == "parent") return {DestKind::parent, OwnerRole::self, DefRef{}};
        if (kind == "space")
            return {DestKind::global, OwnerRole::self,
                    drop ? checked_reference(ref_space(read_uid(v.at("spaceUid")))) : nav_sp};
        if (kind == "inventory") {
            if (!drop) return {DestKind::inventory, OwnerRole::self, nav_sp};
            const auto owner_s = v.at("owner").as_string();
            if (owner_s != "self" && owner_s != "interaction-target") syntax_err();
            if (strict && owner_s == "interaction-target") syntax_err();
            return {DestKind::inventory,
                    owner_s == "self" ? OwnerRole::self : OwnerRole::interaction_target,
                    outcome_operand([&] { return checked_reference(ref_space(read_uid(v.at("spaceUid")))); })};
        }
        syntax_err();
    };

    auto compile_effect = [&](Value ev) -> EffectInstr {
        EffectInstr res{};
        res.available = read_gate(ev, true);
        const auto tag = outcome_operand([&] { return ev.at("type").as_string(); });
        if (!tag) {
            res.body = InvalidEff{tag.error()};
            return res;
        }
        const auto t = *tag;
        if (t == "counter") {
            res.body = CounterEff{
                outcome_operand([&] { return checked_reference(ref_counter(read_uid(ev.at("counterUid")))); }),
                outcome_operand([&] {
                    const auto delta = serakki::counter::admit(ev.at("delta").as_integer());
                    if (!delta) syntax_err();
                    return *delta;
                }),
            };
        } else if (t == "counter-transfer") {
            res.body = TransferEff{outcome_operand([&] {
                return checked_reference(ref_counter(read_uid(ev.at("counterUid"))));
            })};
        } else if (t == "time") {
            res.body = ClockEff{outcome_operand([&] {
                const auto c = serakki::clock::admit(ev.at("timeOfDayMs").as_integer());
                if (!c) syntax_err();
                return *c;
            })};
        } else if (t == "atmosphere") {
            res.body = AtmoEff{
                outcome_operand([&] { return checked_reference(ref_atmo(read_uid(ev.at("atmosphereUid")))); }),
                outcome_operand([&] {
                    const auto duration = read_u64(ev.at("durationMs"));
                    if (strict && duration > serakki::clock::kDayMs) syntax_err();
                    return duration;
                }),
            };
        } else if (t == "playlist") {
            const auto playlist_uid = outcome_operand([&] { return read_uid(ev.at("playlistUid")); });
            if (!playlist_uid || !out.playlists().uids.contains(*playlist_uid)) throw InvalidPlaylistUid{};
            res.body = PlaylistEff{*playlist_uid};
        } else if (t == "remove") {
            res.body = RemoveEff{};
        } else if (t == "replace") {
            res.body = ReplaceEff{outcome_operand([&] {
                return checked_reference(ref_item(read_uid(ev.at("itemUid"))));
            })};
        } else if (t == "space") {
            res.body = SpaceNavEff{outcome_operand([&] { return read_dest(ev.at("space"), false); })};
        } else if (t == "space-reset") {
            res.body = SpaceResetEff{
                outcome_operand([&] { return checked_reference(ref_space(read_uid(ev.at("spaceUid")))); }),
                outcome_operand([&] { return checked_reference(ref_space(read_opt_uid(ev, "targetSpaceUid", true))); }),
            };
        } else if (t == "move") {
            if (owner == OutcomeOwner::interaction) {
                res.body = InvalidEff{{"Move is not allowed in interaction branches."}};
            } else {
                res.body = MoveEff{outcome_operand([&]() -> std::optional<serakki::selector::Selector> {
                    const auto target_value = ev.find("target");
                    if (!target_value || target_value->is_null()) return std::nullopt;
                    const auto selector = serakki::selector::read(*target_value, *this);
                    (void)checked_reference(selector.target);
                    return selector;
                })};
            }
        } else if (t == "order") {
            auto target = outcome_operand([&] {
                const Value tv = ev.at("target");
                OrderTargetSpec spec{};
                if (!tv.is_object()) syntax_err();
                const auto tt = tv.at("type").as_string();
                if (tt == "self") {
                    spec.is_self = true;
                    return spec;
                }
                if (tt != "query") syntax_err();
                spec.item = checked_reference(ref_item(read_uid(tv.at("itemUid"))));
                spec.reach = serakki::query::read_reach(tv.at("distance"), false);
                return spec;
            });
            auto recipe = outcome_operand([&] {
                const Uid uid = read_uid(ev.at("productionUid"));
                if (strict && out.find_recipe(target->is_self ? owner_item : target->item.idx, uid) == kNoDef)
                    syntax_err();
                return uid;
            });
            res.body = OrderEff{std::move(target), std::move(recipe)};
        } else if (t == "item") {
            ItemEff ie{};
            const auto subj = outcome_operand([&] { return ev.at("subject").as_string(); });
            if (!subj || (*subj != "item" && *subj != "self")) {
                if (strict) syntax_err();
                res.body = InvalidEff{{"Invalid item outcome subject."}};
                return res;
            }
            ie.is_self = (*subj == "self");
            ie.placement = outcome_operand([&] {
                const auto p = ev.find("placement");
                if (!p) return PlacementKind::drop;
                const auto s = p->as_string();
                if (s == "drop") return PlacementKind::drop;
                if (s == "random") return PlacementKind::random;
                syntax_err();
            });
            ie.dest = outcome_operand([&]() -> std::optional<DestSpec> {
                const auto d = ev.find("destination");
                if (!d || d->is_null()) return std::nullopt;
                return read_dest(*d, true);
            });
            ie.target = outcome_operand([&]() -> std::optional<SpawnTarget> {
                const auto tv = ev.find("target");
                if (!tv || tv->is_null()) return std::nullopt;
                if (tv->at("type").as_string() != "position") syntax_err();
                return SpawnTarget{
                    checked_reference(ref_space(read_uid(tv->at("spaceUid")))),
                    read_u64(tv->at("x")),
                    read_u64(tv->at("y")),
                };
            });
            if (strict) {
                const auto &destination = *ie.dest;
                if (*ie.target && (destination || ie.is_self || *ie.placement != PlacementKind::drop))
                    syntax_err();
                if (ie.is_self && destination && destination->kind == DestKind::inventory)
                    syntax_err();
            }
            if (!ie.is_self) {
                ie.item = outcome_operand([&] { return checked_reference(ref_item(read_uid(ev.at("itemUid")))); });
                ie.qty = outcome_operand([&] {
                    const Value qv = ev.at("quantity");
                    if (qv.is_integer()) {
                        const auto n = read_u64(qv);
                        if (n == 0) syntax_err();
                        return QuantityRange{n, n};
                    }
                    if (!qv.is_object()) syntax_err();
                    const auto mn = read_u64(qv.at("min"));
                    const auto mx = read_u64(qv.at("max"));
                    if (mn == 0 || mx < mn) syntax_err();
                    return QuantityRange{mn, mx};
                });
            }
            res.body = std::move(ie);
        } else {
            if (strict) syntax_err();
            res.body = InvalidEff{{"Unknown Outcome type."}};
        }
        return res;
    };

    auto compile_effect_array = [&](Value arr) -> Compiled<Slice> {
        return outcome_operand([&] {
            if (!arr.is_array()) syntax_err();
            const auto begin = static_cast<std::uint32_t>(out.effects_.size());
            out.effects_.reserve(out.effects_.size() + arr.size());
            for (const auto e : arr) out.effects_.push_back(compile_effect(e));
            return Slice{begin, static_cast<std::uint32_t>(out.effects_.size()) - begin};
        });
    };

    auto compile_chances_array = [&](Value arr) -> Compiled<Slice> {
        return outcome_operand([&] {
            if (!arr.is_array() || arr.size() == 0) syntax_err();
            const auto begin = static_cast<std::uint32_t>(out.chances_.size());
            std::vector<ChanceGroup> tmp;
            tmp.reserve(arr.size());
            for (const auto rv : arr) {
                ChanceGroup cg{};
                cg.chance = outcome_operand([&] {
                    const auto c = rv.find("chance");
                    if (!c) return ChanceGroup::kPercentScale;
                    const auto percent = read_u64(*c);
                    if (percent > ChanceGroup::kPercentScale) syntax_err();
                    return static_cast<std::uint32_t>(percent);
                });
                cg.effects = outcome_operand([&] { return compile_effect_array(rv.at("outcome")).value(); });
                tmp.push_back(std::move(cg));
            }
            for (auto &cg : tmp) out.chances_.push_back(std::move(cg));
            return Slice{begin, static_cast<std::uint32_t>(out.chances_.size()) - begin};
        });
    };

    auto compile_choice = [&](Value cv, bool weighted) -> ChoiceBranch {
        ChoiceBranch cb{};
        cb.available = read_gate(cv, weighted);
        if (weighted) cb.weight = outcome_operand([&] {
            const auto encoded = cv.find("weight");
            if (!encoded) return std::uint8_t{1};
            const auto weight = read_u64(*encoded);
            if (weight == 0 || weight > ChoiceBranch::kMaxWeight) syntax_err();
            return static_cast<std::uint8_t>(weight);
        });
        cb.form = outcome_operand([&] {
            const auto s = cv.at("type").as_string();
            if (s == "sequence") return OutcomeForm::sequence;
            if (s == "roll") return OutcomeForm::rolls;
            syntax_err();
        });
        if (cb.form) {
            if (*cb.form == OutcomeForm::sequence)
                cb.entries = outcome_operand([&] {
                    auto sl = compile_effect_array(cv.at("outcome"));
                    if (!sl) syntax_err();
                    return *sl;
                });
            else
                cb.entries = outcome_operand([&] {
                    auto sl = compile_chances_array(cv.at("roll"));
                    if (!sl) syntax_err();
                    return *sl;
                });
        } else {
            cb.entries = std::unexpected{cb.form.error()};
        }
        return cb;
    };

    OutcomeProgram prog{};
    prog.available = read_gate(plan_val, owner != OutcomeOwner::production);
    prog.form = outcome_operand([&] {
        const auto s = plan_val.at("type").as_string();
        if (s == "sequence") return OutcomeForm::sequence;
        if (s == "roll") return OutcomeForm::rolls;
        if (s == "roll-set") return OutcomeForm::weighted;
        syntax_err();
    });
    if (prog.form) {
        if (*prog.form == OutcomeForm::weighted) {
            prog.choices = outcome_operand([&] {
                const Value sets = plan_val.at("sets");
                if (!sets.is_array() || sets.size() == 0) syntax_err();
                const auto begin = static_cast<std::uint32_t>(out.choices_.size());
                std::vector<ChoiceBranch> tmp;
                tmp.reserve(sets.size());
                for (const auto sv : sets) tmp.push_back(compile_choice(sv, true));
                for (auto &cb : tmp) out.choices_.push_back(std::move(cb));
                return Slice{begin, static_cast<std::uint32_t>(out.choices_.size()) - begin};
            });
        } else {
            const auto begin = static_cast<std::uint32_t>(out.choices_.size());
            out.choices_.push_back(compile_choice(plan_val, false));
            prog.choices = Slice{begin, 1};
        }
    } else {
        prog.choices = std::unexpected{prog.form.error()};
    }

    if (prog.available && prog.available->uid == 0 && prog.form && *prog.form == OutcomeForm::sequence &&
        prog.choices && prog.choices->count == 1) {
        const auto &cb = out.choices_[prog.choices->begin];
        if (cb.entries) {
            bool all_direct = true;
            for (const auto &ef : out.effects(*cb.entries)) {
                if (!ef.available || ef.available->uid != 0) {
                    all_direct = false;
                    break;
                }
                const auto *ce = std::get_if<CounterEff>(&ef.body);
                if (!ce || !ce->counter || !ce->counter->found() || !ce->delta) {
                    all_direct = false;
                    break;
                }
            }
            prog.fast_direct_counters = all_direct;
        }
    }

    const auto pidx = static_cast<std::uint32_t>(out.outcome_programs_.size());
    out.outcome_programs_.push_back(std::move(prog));
    return pidx;
} catch (const InvalidPlaylistUid &) {
    throw Failure(WireErrorCode::invalid_message, "Playlist Outcome must reference an existing playlist.");
}

} // namespace neon
