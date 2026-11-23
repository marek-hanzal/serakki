// long-file: 372 lines; lowers one authored Outcome into its choice, chance and effect tables.
#include "skb3-value/schema/value.hpp"
#include "config/config_builder.hpp"
#include "query/fn/read.hpp"
#include "selector/fn/read.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "config/schema/slice.hpp"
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
#include "selector/schema/selector.hpp"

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

} // namespace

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
