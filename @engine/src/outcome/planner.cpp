// long-file: 443 lines; resolves one immutable Outcome plan against pinned state in authored order.
#include "outcome/planner.hpp"

#include "runtime-undo/service/rewind_guard.hpp"
#include "error/failure.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "random/service/random_service.hpp"
#include "kernel/types.hpp"
#include "outcome/outcome_types.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-item/schema/items.hpp"
#include "move/schema/selection.hpp"

#include <algorithm>
#include <cstdint>
#include <tuple>
#include <type_traits>
#include <compare>
#include <optional>
#include <span>
#include <string>
#include <utility>
#include <variant>

namespace neon {

using serakki::runtime::Runtime;
using serakki::runtime::undo::RewindGuard;

using BoardLocation = serakki::board::location::Location;
using serakki::slot::Slot;
using serakki::random::RandomService;

namespace {

template <typename T>
const T &admit(const Compiled<T> &v) {
    if (!v) throw Failure(WireErrorCode::invalid_runtime, v.error().message);
    return *v;
}

bool within_reach(Reach r, BoardLocation origin, BoardLocation cand) noexcept {
    if (r == Reach::world) return true;
    if (origin.space != cand.space) return false;
    const auto dx = origin.x > cand.x ? origin.x - cand.x : cand.x - origin.x;
    const auto dy = origin.y > cand.y ? origin.y - cand.y : cand.y - origin.y;
    const auto d = std::max(dx, dy);
    switch (r) {
    case Reach::board: return true;
    case Reach::self: return d == 0;
    case Reach::adjacent: return d == 1;
    case Reach::adjacent_or_two: return d == 1 || d == 2;
    case Reach::two: return d == 2;
    case Reach::away: return d > 0;
    case Reach::world: return true;
    }
    return false;
}

} // namespace

Failure outcome_refusal_to_failure(const OutcomeRefusal &r) {
    return std::visit(
        [&](const auto &x) -> Failure {
            using T = std::decay_t<decltype(x)>;
            if constexpr (std::is_same_v<T, HeldRefusal>) {
                return Failure(WireErrorCode::item_held, {{FailureField::item_id, x.item}}, r.message);
            } else if constexpr (std::is_same_v<T, OrderRefusal>) {
                return Failure(WireErrorCode::order_unavailable, r.message);
            } else if constexpr (std::is_same_v<T, MoveRefusal>) {
                return Failure(
                    WireErrorCode::move_blocked,
                    {{FailureField::reason, x.reason == MoveBlockReason::no_route ? "no-route" : "no-interaction"}},
                    r.message
                );
            } else if constexpr (std::is_same_v<T, FullRefusal>) {
                return Failure(
                    WireErrorCode::placement_unavailable,
                    {{FailureField::reason, "board:full"}},
                    r.message
                );
            } else if constexpr (std::is_same_v<T, SpaceRefusal>) {
                std::vector<FailureRef> refs;
                if (x.space) refs.emplace_back(FailureField::space, x.space);
                if (x.def_uid) refs.emplace_back(FailureField::space_uid, x.def_uid);
                return Failure(WireErrorCode::space_not_found, std::move(refs), r.message);
            } else if constexpr (std::is_same_v<T, DestRefusal>) {
                const char *reason = "full";
                switch (x.reason) {
                case DestFailReason::missing_owner: reason = "missing-owner"; break;
                case DestFailReason::missing_previous: reason = "missing-previous"; break;
                case DestFailReason::self_inventory: reason = "self-inventory"; break;
                case DestFailReason::full: reason = "full"; break;
                }
                return Failure(
                    WireErrorCode::drop_destination_unavailable,
                    {{FailureField::reason, reason}},
                    r.message
                );
            } else if constexpr (std::is_same_v<T, InteractionRefusal>) {
                return Failure(
                    InteractionFailureDetail{x.rule_uid, x.receiver, x.changed_item, x.condition},
                    r.message
                );
            }
        },
        r.reason
    );
}

void OutcomePlanner::prepare(
    std::uint32_t program_idx,
    const OutcomeFrame &frame,
    RandomService &random,
    SelectedPlan &out
) {
    out.clear();
    const auto &prog = cfg_.outcome(program_idx);
    const DefRef avail = admit(prog.available);
    if (avail.uid != 0 && !serakki::condition::evaluate(avail, frame.context, condition_scratch_).active) return;
    prepare_admitted(program_idx, frame, random, out);
}

void OutcomePlanner::prepare_admitted(
    std::uint32_t program_idx,
    const OutcomeFrame &frame,
    RandomService &random,
    SelectedPlan &out
) {
    out.clear();
    out.pop_mark = frame.context.population_mark;
    out.self_mark = frame.context.self_mark;
    out.ctx_mark = frame.context.context_mark;
    out.origin = frame.context.origin.value_or(BoardLocation{});

    const auto &prog = cfg_.outcome(program_idx);
    out.fast_counters = prog.fast_direct_counters;

    Runtime &w = frame.context.runtime;

    // Observe Self from self_mark snapshot (zero-cost when already at self_mark).
    serakki::identity::Identity self_id = 0;
    DefRef self_def{};
    if (frame.context.self_slot != kNoSlot) {
        RewindGuard g(w, frame.context.self_mark);
        self_id = w.items().id(frame.context.self_slot);
        if (self_id != 0) {
            const DefIdx di = w.items().definition_index(frame.context.self_slot);
            self_def = {cfg_.item(di).uid, di};
        }
    }
    out.origin_item = self_id;
    out.owner_def = self_def;

    auto require_self = [&]() {
        if (self_id == 0) {
            throw Failure(
                WireErrorCode::outcome_context,
                {{FailureField::reason, "missing-self"}},
                "Outcome Self context is missing."
            );
        }
    };

    auto require_origin = [&]() -> BoardLocation {
        if (!frame.context.origin) {
            throw Failure(
                WireErrorCode::outcome_context,
                {{FailureField::reason, "missing-origin"}},
                "Outcome origin context is missing."
            );
        }
        return *frame.context.origin;
    };

    auto eval_gate = [&](const Compiled<DefRef> &g) -> bool {
        const DefRef ref = admit(g);
        return ref.uid == 0 || serakki::condition::evaluate(ref, frame.context, condition_scratch_).active;
    };

    // 1. Choose branch (sequence/rolls have 1 choice; weighted evaluates available + draws if >= 2).
    const OutcomeForm form = admit(prog.form);
    const auto all_choices = cfg_.choices(admit(prog.choices));
    const ChoiceBranch *chosen = nullptr;
    if (form != OutcomeForm::weighted) {
        chosen = all_choices.empty() ? nullptr : &all_choices.front();
    } else {
        eligible_.clear();
        for (const auto &cb : all_choices) {
            if (eval_gate(cb.available)) eligible_.push_back(&cb);
        }
        if (eligible_.empty()) return;
        if (eligible_.size() == 1) {
            chosen = eligible_.front();
        } else {
            std::uint64_t total = 0;
            for (const auto *cb : eligible_) total += admit(cb->weight);
            const auto ticket = random.below(total);
            std::uint64_t boundary = 0;
            chosen = eligible_.back();
            for (const auto *cb : eligible_) {
                boundary += admit(cb->weight);
                if (ticket < boundary) {
                    chosen = cb;
                    break;
                }
            }
        }
    }
    if (!chosen) return;

    auto resolve_dest = [&](const DestSpec &d) -> SelectedDest {
        SelectedDest sd{};
        sd.kind = d.kind;
        switch (d.kind) {
        case DestKind::previous: {
            RewindGuard g(w, frame.context.population_mark);
            sd.captured_space = w.previous_space();
            break;
        }
        case DestKind::parent:
            sd.captured_space = require_origin().space;
            break;
        case DestKind::global:
            sd.space = admit(d.space);
            break;
        case DestKind::inventory:
            sd.owner_is_self = (d.owner == OwnerRole::self);
            if (sd.owner_is_self) {
                require_self();
                sd.owner_id = self_id;
            } else {
                if (frame.interaction_target == 0) {
                    throw Failure(
                        WireErrorCode::outcome_context,
                        {{FailureField::reason, "missing-interaction-target"}},
                        "Interaction target context is missing."
                    );
                }
                sd.owner_id = frame.interaction_target;
            }
            sd.space = admit(d.space);
            break;
        }
        return sd;
    };

    auto resolve_effect = [&](const EffectInstr &ins) {
        if (!eval_gate(ins.available)) return;
        std::visit(
            [&](const auto &b) {
                using T = std::decay_t<decltype(b)>;
                if constexpr (std::is_same_v<T, InvalidEff>) {
                    throw Failure(WireErrorCode::invalid_runtime, b.fault.message);
                } else if constexpr (std::is_same_v<T, CounterEff>) {
                    require_self();
                    const DefRef cref = admit(b.counter);
                    if (!cref.found()) {
                        throw Failure(
                            WireErrorCode::counter_evaluation,
                            {{FailureField::item_id, self_id},
                             {FailureField::counter_uid, cref.uid},
                             {FailureField::reason, "missing-counter"}},
                            "Counter is missing from the project config."
                        );
                    }
                    out.effects.emplace_back(SelectedCounter{self_id, self_def.uid, cref, admit(b.delta)});
                } else if constexpr (std::is_same_v<T, TransferEff>) {
                    require_self();
                    const DefRef cref = admit(b.counter);
                    if (!cref.found()) {
                        throw Failure(
                            WireErrorCode::counter_evaluation,
                            {{FailureField::counter_uid, cref.uid},
                             {FailureField::reason, "missing-counter"}},
                            "Transferred Counter is missing from the project config."
                        );
                    }
                    out.effects.emplace_back(SelectedTransfer{self_id, cref});
                } else if constexpr (std::is_same_v<T, ClockEff>) {
                    out.effects.emplace_back(SelectedClock{admit(b.time)});
                } else if constexpr (std::is_same_v<T, AtmoEff>) {
                    const BoardLocation orig = require_origin();
                    const DefRef aref = admit(b.atmosphere);
                    const auto duration_ms = admit(b.duration_ms);
                    out.effects.emplace_back(SelectedAtmo{orig.space, aref.uid, duration_ms});
                } else if constexpr (std::is_same_v<T, PlaylistEff>) {
                    out.effects.emplace_back(SelectedPlaylist{admit(b.playlist)});
                } else if constexpr (std::is_same_v<T, RemoveEff>) {
                    require_self();
                    out.effects.emplace_back(SelectedRemove{self_id});
                } else if constexpr (std::is_same_v<T, ReplaceEff>) {
                    require_self();
                    const DefRef iref = admit(b.item);
                    if (!iref.found()) {
                        throw Failure(
                            WireErrorCode::item_not_found,
                            {{FailureField::item_uid, iref.uid}},
                            "Replace Item definition is missing."
                        );
                    }
                    out.effects.emplace_back(SelectedReplace{self_id, iref});
                } else if constexpr (std::is_same_v<T, SpaceNavEff>) {
                    out.effects.emplace_back(SelectedSpaceNav{resolve_dest(admit(b.dest))});
                } else if constexpr (std::is_same_v<T, SpaceResetEff>) {
                    const DefRef new_sp = admit(b.space);
                    const DefRef tgt_sp = admit(b.target_space);
                    if (tgt_sp.uid != 0) {
                        out.effects.emplace_back(SelectedSpaceReset{new_sp, 0, tgt_sp});
                    } else {
                        const BoardLocation orig = require_origin();
                        out.effects.emplace_back(SelectedSpaceReset{new_sp, orig.space, {}});
                    }
                } else if constexpr (std::is_same_v<T, MoveEff>) {
                    require_self();
                    out.effects.emplace_back(serakki::move::Selection{self_id, self_def, admit(b.target)});
                } else if constexpr (std::is_same_v<T, OrderEff>) {
                    const serakki::uid::Uid rec_uid = admit(b.recipe_uid);
                    const OrderTargetSpec spec = admit(b.target);
                    SelectedOrder so{};
                    so.is_self = spec.is_self;
                    so.recipe_uid = rec_uid;
                    so.cand_begin = static_cast<std::uint32_t>(out.order_candidates.size());
                    if (spec.is_self) {
                        require_self();
                        so.self_id = self_id;
                        if (cfg_.find_recipe(self_def.idx, rec_uid) == kNoDef) {
                            throw Failure(
                                WireErrorCode::order_reference,
                                {{FailureField::item_uid, self_def.uid},
                                 {FailureField::production_uid, rec_uid}},
                                "Order recipe is missing on Self."
                            );
                        }
                        out.order_candidates.push_back({self_id, self_def.idx, out.origin});
                    } else {
                        const BoardLocation orig = require_origin();
                        if (!spec.item.found() || cfg_.find_recipe(spec.item.idx, rec_uid) == kNoDef) {
                            throw Failure(
                                WireErrorCode::order_reference,
                                {{FailureField::item_uid, spec.item.uid},
                                 {FailureField::production_uid, rec_uid}},
                                "The selected Item has no referenced Production."
                            );
                        }
                        // Collect matching live items from pinned population snapshot.
                        RewindGuard g(w, frame.context.population_mark);
                        const Slot sp_slot = w.spaces().find(orig.space);
                        if (sp_slot != kNoSlot) {
                            struct Ranked {
                                std::uint64_t dist;
                                std::uint64_t y;
                                std::uint64_t x;
                                serakki::identity::Identity id;
                                OrderCandidate cand;
                            };
                            std::vector<Ranked> ranked;
                            for (Slot s = w.first_space_item(sp_slot); s != kNoSlot; s = w.next_space_item(s)) {
                                if (w.items().definition_index(s) != spec.item.idx) continue;
                                const BoardLocation loc = w.items().location(s);
                                if (!within_reach(spec.reach, orig, loc)) continue;
                                const auto dx = orig.x > loc.x ? orig.x - loc.x : loc.x - orig.x;
                                const auto dy = orig.y > loc.y ? orig.y - loc.y : loc.y - orig.y;
                                ranked.push_back(
                                    {std::max(dx, dy),
                                     loc.y,
                                     loc.x,
                                     w.items().id(s),
                                     {w.items().id(s), spec.item.idx, loc}}
                                );
                            }
                            std::ranges::sort(ranked, [](const Ranked &a, const Ranked &c) {
                                return std::tie(a.dist, a.y, a.x, a.id) < std::tie(c.dist, c.y, c.x, c.id);
                            });
                            for (const auto &r : ranked) out.order_candidates.push_back(r.cand);
                        }
                    }
                    so.cand_count = static_cast<std::uint32_t>(out.order_candidates.size()) - so.cand_begin;
                    out.effects.emplace_back(so);
                } else if constexpr (std::is_same_v<T, ItemEff>) {
                    SelectedItemDrop sid{};
                    sid.is_self = b.is_self;
                    sid.placement = admit(b.placement);
                    const auto &raw_dest = admit(b.dest);
                    const auto &raw_target = admit(b.target);
                    if (raw_dest && raw_target)
                        throw Failure(WireErrorCode::invalid_runtime, "Item outcome cannot specify both destination and target.");
                    if (b.is_self) {
                        require_self();
                        sid.self_id = self_id;
                        sid.quantity = 1;
                    } else {
                        sid.item = admit(b.item);
                        const QuantityRange qr = admit(b.qty);
                        sid.quantity = (qr.min_q == qr.max_q) ? qr.min_q : random.integer(qr.min_q, qr.max_q, false);
                    }
                    if (raw_dest) {
                        sid.dest = resolve_dest(*raw_dest);
                        if (b.is_self && sid.dest->kind == DestKind::inventory && sid.dest->owner_is_self) {
                            throw Failure(
                                WireErrorCode::invalid_runtime,
                                "Self relocation cannot target Self Inventory."
                            );
                        }
                    }
                    if (raw_target) sid.target = *raw_target;
                    sid.origin_item = self_id;
                    sid.anchor = frame.placement_anchor;
                    out.effects.emplace_back(std::move(sid));
                }
            },
            ins.body
        );
    };

    const OutcomeForm cform = admit(chosen->form);
    const Slice entries = admit(chosen->entries);
    if (cform == OutcomeForm::sequence) {
        for (const auto &ef : cfg_.effects(entries)) resolve_effect(ef);
    } else if (cform == OutcomeForm::rolls) {
        for (const auto &cg : cfg_.chances(entries)) {
            const auto percent = admit(cg.chance);
            if (percent == ChanceGroup::kPercentScale ||
                (percent != 0 && random.below(ChanceGroup::kPercentScale) < percent)) {
                for (const auto &ef : cfg_.effects(admit(cg.effects))) resolve_effect(ef);
            }
        }
    } else {
        throw Failure(WireErrorCode::invalid_runtime, "Selected Outcome group is invalid.");
    }
}

} // namespace neon
