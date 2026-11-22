// long-file: 599 lines; lowers authored Conditions and Outcomes into Config-owned program, probe, and operand tables.
#include "config/config_builder.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "protocol/skb3_reader.hpp"
#include "uid/schema/uid.hpp"

#include <algorithm>
#include <stdexcept>
#include <cstdint>
#include <exception>
#include <expected>
#include <optional>
#include <span>
#include <string>
#include <string_view>
#include <utility>
#include <variant>
#include <vector>

namespace neon {

using serakki::uid::Uid;

namespace {

struct SyntaxErr final : std::exception {};

[[noreturn]] void syntax_err() { throw SyntaxErr{}; }

} // namespace

CondProgram ConfigBuilder::compile_condition(DefIdx owner_item, Skb3Val cond_val) {
    CondProgram prog;
    prog.uid = read_uid(cond_val.at("uid"));
    prog.owner_item = owner_item;
    prog.code.begin = static_cast<std::uint32_t>(out.cond_code_.size());
    prog.probes.begin = static_cast<std::uint32_t>(out.cond_probes_.size());
    prog.prereqs.begin = static_cast<std::uint32_t>(out.cond_prereqs_.size());

    auto push_fault = [&](DeferredFault f, std::uint32_t instr, Uid grp, std::uint32_t ridx) {
        const std::uint32_t fidx = add_fault(std::move(f));
        out.cond_probes_.push_back({ProbeKind::fault, instr, fidx, grp, ridx});
        prog.has_fault_probe = true;
    };

    struct Frame {
        Skb3Val node;
        Uid group_uid = 0;
        std::uint32_t rule_index = kNoDef;
        std::uint32_t depth = 0;
        bool inverted = false;
        std::optional<std::uint32_t> head;
        std::uint32_t next_child = 0;
        Uid child_group_uid = 0;
        Skb3Val children_arr{};
    };

    std::vector<Frame> stack;
    stack.push_back(Frame{cond_val.at("root"), 0, 0, 0, false, {}, 0, 0, {}});
    std::uint32_t last_hint = kNoDef;

    while (!stack.empty()) {
        auto &f = stack.back();
        if (f.head) {
            if (f.next_child < f.children_arr.size()) {
                const std::uint32_t cidx = f.next_child++;
                const Skb3Val child = f.children_arr.elem(cidx);
                stack.push_back(Frame{child, f.child_group_uid, cidx, f.depth + 1, f.inverted, {}, 0, 0, {}});
            } else {
                auto &head_ins = out.cond_code_[*f.head];
                head_ins.end = static_cast<std::uint32_t>(out.cond_code_.size());
                if (last_hint != kNoDef && last_hint > *f.head) head_ins.last_hint = last_hint;
                stack.pop_back();
            }
            continue;
        }

        const Skb3Val node = f.node;
        const Uid grp = f.group_uid;
        const std::uint32_t ridx = f.rule_index;
        const auto instr = static_cast<std::uint32_t>(out.cond_code_.size());

        try {
            if (!node.is_object()) syntax_err();
            const auto kind = node.at("type").as_string();
            const bool inv = f.inverted != node.flag("not", false);

            if (kind == "group") {
                const Uid guid = read_uid(node.at("uid"));
                rule_group_uids.push_back(guid);
                const Skb3Val ch = node.at("children");
                if (!ch.is_array()) syntax_err();
                if (ch.size() == 0) {
                    push_fault({"", FaultKind::empty_group, 0}, instr, guid, kNoDef);
                    stack.pop_back();
                    continue;
                }
                const auto op_s = node.at("operator").as_string();
                if (op_s != "and" && op_s != "or") syntax_err();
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
                operand = HasCounterOp{cref};
                out.cond_probes_.push_back({ProbeKind::counter, instr, op_idx, grp, ridx});
            } else if (kind == "counter") {
                ins.op = CondOp::counter_range;
                const DefRef cref = ref_counter(read_uid(node.at("counterUid")));
                CounterRangeOp cr{};
                cr.counter = cref;
                if (const auto mn = node.find("min")) {
                    const auto mv = CounterVal::admit_integer(mn->as_integer());
                    if (!mv) syntax_err();
                    cr.min_v = *mv;
                }
                if (const auto mx = node.find("max")) {
                    const auto mv = CounterVal::admit_integer(mx->as_integer());
                    if (!mv) syntax_err();
                    cr.max_v = *mv;
                }
                if (!cr.min_v && !cr.max_v) syntax_err();
                if (cr.min_v && cr.max_v && cr.max_v->units < cr.min_v->units) syntax_err();
                cr.min_inc = node.flag("minInclusive", true);
                cr.max_inc = node.flag("maxInclusive", true);
                operand = cr;
                out.cond_probes_.push_back({ProbeKind::counter, instr, op_idx, grp, ridx});
                out.cond_prereqs_.push_back({cref, instr});
                if (cref.found() && cref.idx < 64) {
                    prog.prereq_mask64 |= (std::uint64_t{1} << cref.idx);
                } else {
                    prog.prereq_all_under64 = false;
                }
            } else if (kind == "time") {
                ins.op = CondOp::clock_range;
                const auto mn = Clock::admit_integer(node.at("min").as_integer());
                const auto mx = Clock::admit_integer(node.at("max").as_integer());
                if (!mn || !mx) syntax_err();
                operand = ClockRangeOp{*mn, *mx};
            } else if (kind == "range") {
                ins.op = CondOp::pop_range;
                const QuerySpec q = read_query(node.at("query"), true);
                PopRangeOp pr{};
                pr.query = q;
                if (const auto mn = node.find("min")) pr.min_c = read_u64(*mn);
                if (const auto mx = node.find("max")) pr.max_c = read_u64(*mx);
                if (!pr.min_c && !pr.max_c) syntax_err();
                if (pr.min_c && pr.max_c && *pr.max_c < *pr.min_c) syntax_err();
                operand = pr;
                if (q.reach != Reach::world)
                    out.cond_probes_.push_back({ProbeKind::origin, instr, op_idx, grp, ridx});
                if (q.selector.kind == SelectorKind::item && !q.selector.target.found())
                    push_fault({"", FaultKind::missing_item, q.selector.target.uid}, instr, grp, ridx);
                else if (q.selector.kind == SelectorKind::group && !q.selector.target.found())
                    push_fault({"", FaultKind::missing_group, q.selector.target.uid}, instr, grp, ridx);
            } else if (kind == "pattern") {
                ins.op = CondOp::pattern;
                const Skb3Val cells = node.at("cells");
                if (!cells.is_array() || cells.size() == 0 || cells.size() > 8) syntax_err();
                PatternOp pop{};
                pop.cells.begin = static_cast<std::uint32_t>(out.pattern_cells_.size());
                pop.occupancy_only = true;
                std::uint16_t seen_mask = 0;
                out.cond_probes_.push_back({ProbeKind::origin, instr, op_idx, grp, ridx});
                for (const auto cv : cells) {
                    const auto dx = cv.at("dx").as_integer();
                    const auto dy = cv.at("dy").as_integer();
                    if (dx < -1 || dx > 1 || dy < -1 || dy > 1 || (dx == 0 && dy == 0)) syntax_err();
                    const unsigned bit = static_cast<unsigned>((dy + 1) * 3 + (dx + 1));
                    if (seen_mask & (std::uint16_t{1} << bit)) syntax_err();
                    seen_mask |= static_cast<std::uint16_t>(std::uint16_t{1} << bit);
                    PatternCell pc{};
                    pc.dx = static_cast<std::int8_t>(dx);
                    pc.dy = static_cast<std::int8_t>(dy);
                    const Skb3Val ex = cv.at("expect");
                    if (ex.is_string() && ex.as_string() == "empty") {
                        pc.expect_empty = true;
                        pop.occ_empty_mask |= static_cast<std::uint16_t>(std::uint16_t{1} << bit);
                    } else {
                        pc.selector = read_selector(ex);
                        if (pc.selector.kind == SelectorKind::any) {
                            pop.occ_req_mask |= static_cast<std::uint16_t>(std::uint16_t{1} << bit);
                        } else {
                            pop.occupancy_only = false;
                            if (pc.selector.kind == SelectorKind::item && !pc.selector.target.found())
                                push_fault({"", FaultKind::missing_item, pc.selector.target.uid}, instr, grp, ridx);
                            else if (pc.selector.kind == SelectorKind::group && !pc.selector.target.found())
                                push_fault({"", FaultKind::missing_group, pc.selector.target.uid}, instr, grp, ridx);
                        }
                    }
                    out.pattern_cells_.push_back(pc);
                }
                pop.cells.count = static_cast<std::uint32_t>(out.pattern_cells_.size()) - pop.cells.begin;
                operand = pop;
            } else if (kind == "in-space") {
                ins.op = CondOp::in_space;
                const DefRef sref = ref_space(read_uid(node.at("spaceUid")));
                operand = InSpaceOp{sref};
                out.cond_probes_.push_back({ProbeKind::origin, instr, op_idx, grp, ridx});
                if (!sref.found())
                    push_fault({"", FaultKind::missing_space, sref.uid}, instr, grp, ridx);
            } else if (kind == "atmosphere-phase") {
                ins.op = CondOp::atmo_phase;
                AtmoPhaseOp aop{};
                const Skb3Val spv = node.at("space");
                const auto spt = spv.at("type").as_string();
                if (spt == "origin") {
                    out.cond_probes_.push_back({ProbeKind::origin, instr, op_idx, grp, ridx});
                } else if (spt == "space") {
                    aop.named_space = ref_space(read_uid(spv.at("spaceUid")));
                    if (!aop.named_space.found())
                        push_fault({"", FaultKind::missing_space, aop.named_space.uid}, instr, grp, ridx);
                } else {
                    syntax_err();
                }
                aop.atmosphere = ref_atmo(read_uid(node.at("atmosphereUid")));
                const Uid puid = read_opt_uid(node, "phaseUid", true);
                if (puid) {
                    aop.phase.uid = puid;
                    if (aop.atmosphere.found()) {
                        const auto &phases = out.atmospheres_[aop.atmosphere.idx].phases;
                        for (DefIdx pi = 0; pi < phases.size(); ++pi) {
                            if (phases[pi].uid == puid) {
                                aop.phase.idx = pi;
                                break;
                            }
                        }
                    }
                }
                operand = aop;
                if (!aop.atmosphere.found())
                    push_fault({"", FaultKind::missing_atmosphere, aop.atmosphere.uid}, instr, grp, ridx);
                else if (puid && !aop.phase.found())
                    push_fault({"", FaultKind::missing_phase, puid}, instr, grp, ridx);
            } else {
                syntax_err();
            }

            ins.operand = op_idx;
            out.cond_operands_.push_back(operand);
            out.cond_code_.push_back(ins);
            if (ins.has_hint) last_hint = instr;
        } catch (...) {
            push_fault({"Invalid Condition operand.", FaultKind::invalid_data, 0}, instr, grp, ridx);
        }
        stack.pop_back();
    }

    prog.code.count = static_cast<std::uint32_t>(out.cond_code_.size()) - prog.code.begin;
    prog.probes.count = static_cast<std::uint32_t>(out.cond_probes_.size()) - prog.probes.begin;
    prog.prereqs.count = static_cast<std::uint32_t>(out.cond_prereqs_.size()) - prog.prereqs.begin;
    return prog;
}

std::uint32_t ConfigBuilder::compile_outcome(Skb3Val plan_val, OutcomeOwner owner, DefIdx owner_item) {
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
        return std::unexpected{DeferredFault{"Invalid functional Outcome value.", FaultKind::invalid_data, 0}};
    };
    auto checked_reference = [strict](DefRef ref) {
        if (strict && ref.uid != 0 && !ref.found()) syntax_err();
        return ref;
    };
    auto read_gate = [&](Skb3Val v, bool present) -> Compiled<DefRef> {
        return outcome_operand([&] {
            if (!present) return DefRef{};
            const Uid uid = read_opt_uid(v, "available");
            return checked_reference(strict ? DefRef{uid, out.find_condition(owner_item, uid)} : ref_cond(uid));
        });
    };

    auto read_dest = [&](Skb3Val v, bool drop) -> DestSpec {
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

    auto compile_effect = [&](Skb3Val ev) -> EffectInstr {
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
                    const auto d = CounterVal::admit_integer(ev.at("delta").as_integer());
                    if (!d) syntax_err();
                    return *d;
                }),
            };
        } else if (t == "counter-transfer") {
            res.body = TransferEff{outcome_operand([&] {
                return checked_reference(ref_counter(read_uid(ev.at("counterUid"))));
            })};
        } else if (t == "time") {
            res.body = ClockEff{outcome_operand([&] {
                const auto c = Clock::admit_integer(ev.at("timeOfDayMs").as_integer());
                if (!c) syntax_err();
                return *c;
            })};
        } else if (t == "atmosphere") {
            res.body = AtmoEff{
                outcome_operand([&] { return checked_reference(ref_atmo(read_uid(ev.at("atmosphereUid")))); }),
                outcome_operand([&] {
                    const auto duration = read_u64(ev.at("durationMs"));
                    if (strict && duration > Clock::kDayMs) syntax_err();
                    return duration;
                }),
            };
        } else if (t == "playlist") {
            res.body = PlaylistEff{outcome_operand([&] {
                return checked_reference(ref_playlist(read_uid(ev.at("playlistUid"))));
            })};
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
                res.body = InvalidEff{{"Move is not allowed in interaction branches.", FaultKind::invalid_data, 0}};
            } else {
                res.body = MoveEff{outcome_operand([&]() -> std::optional<Selector> {
                    const auto tv = ev.find("target");
                    if (!tv || tv->is_null()) return std::nullopt;
                    const auto selector = read_selector(*tv);
                    (void)checked_reference(selector.target);
                    return selector;
                })};
            }
        } else if (t == "order") {
            auto target = outcome_operand([&] {
                const Skb3Val tv = ev.at("target");
                OrderTargetSpec spec{};
                if (!tv.is_object()) syntax_err();
                const auto tt = tv.at("type").as_string();
                if (tt == "self") {
                    spec.is_self = true;
                    return spec;
                }
                if (tt != "query") syntax_err();
                spec.item = checked_reference(ref_item(read_uid(tv.at("itemUid"))));
                spec.reach = read_reach(tv.at("distance"), false);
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
                res.body = InvalidEff{{"Invalid item outcome subject.", FaultKind::invalid_data, 0}};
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
                    const Skb3Val qv = ev.at("quantity");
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
            res.body = InvalidEff{{"Unknown Outcome type.", FaultKind::invalid_data, 0}};
        }
        return res;
    };

    auto compile_effect_array = [&](Skb3Val arr) -> Compiled<Slice> {
        return outcome_operand([&] {
            if (!arr.is_array()) syntax_err();
            const auto begin = static_cast<std::uint32_t>(out.effects_.size());
            out.effects_.reserve(out.effects_.size() + arr.size());
            for (const auto e : arr) out.effects_.push_back(compile_effect(e));
            return Slice{begin, static_cast<std::uint32_t>(out.effects_.size()) - begin};
        });
    };

    auto compile_chances_array = [&](Skb3Val arr) -> Compiled<Slice> {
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

    auto compile_choice = [&](Skb3Val cv, bool weighted) -> ChoiceBranch {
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
                const Skb3Val sets = plan_val.at("sets");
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
}

} // namespace neon
