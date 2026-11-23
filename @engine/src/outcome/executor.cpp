// long-file: 345 lines; applies one Outcome in order and carries shared Replace and Move state across its effects.
#include "outcome/executor.hpp"

#include "counter-transfer/fn/apply.hpp"
#include "runtime-undo/service/savepoint.hpp"
#include "error/failure.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/schema/context.hpp"
#include "condition/schema/result.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "item-replace/fn/apply.hpp"
#include "item-replace/schema/replacement.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "move/fn/execute.hpp"
#include "outcome-placement/fn/apply.hpp"
#include "outcome-plan/fn/require.hpp"
#include "outcome-plan/fn/select.hpp"
#include "outcome-plan/schema/context.hpp"
#include "outcome-plan/schema/counter.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "outcome/fn/held.hpp"
#include "production/production.hpp"
#include "record/service/records.hpp"
#include "runtime/service/runtime.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "space-destination/fn/ensure.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-item/schema/items.hpp"

#include <type_traits>
#include <expected>
#include <optional>
#include <span>
#include <string>
#include <utility>
#include <variant>
#include <vector>

namespace serakki {
namespace move {
struct Selection;
} // namespace move
} // namespace serakki

namespace serakki::random {
class RandomService;
}

namespace serakki::outcome::plan {
struct Atmosphere;
struct Navigation;
struct Order;
struct Placement;
struct Playlist;
struct Remove;
struct Replace;
struct Reset;
struct Time;
struct Transfer;
}

namespace neon {

namespace outcome_plan = serakki::outcome::plan;

using serakki::runtime::Runtime;
using serakki::runtime::undo::Savepoint;

using serakki::counter::record::CounterChangeRecord;
using serakki::item::record::DisappearRecord;
using serakki::space::record::NavigationRecord;

using serakki::identity::Identity;
using BoardLocation = serakki::board::location::Location;
using serakki::uid::Uid;
using serakki::slot::Slot;
using serakki::random::RandomService;
using serakki::outcome::held;

namespace {

OutcomeRefusal space_err(Identity sp, Uid uid, const char *msg) {
    return {SpaceRefusal{sp, uid}, msg};
}

} // namespace

OutcomeStatus OutcomeExecutor::attempt(
    Runtime &world,
    serakki::record::Records &records,
    std::uint32_t program_idx,
    const outcome_plan::Context &context,
    RandomService &random
) {
    const auto &prog = cfg_.outcome(program_idx);
    const auto &condition = context.condition;
    if (prog.fast_direct_counters && condition.self_slot != kNoSlot &&
        condition.self_mark == world.undo_mark() && condition.subject_id != 0 &&
        world.items().id(condition.self_slot) == condition.subject_id) {
        const Slot s = condition.self_slot;
        if (world.items().hold(s) != 0) return std::unexpected(held(condition.subject_id));
        const Uid suid = cfg_.item(world.items().definition_index(s)).uid;
        const auto &cb = cfg_.choices(*prog.choices)[0];
        for (const auto &ef : cfg_.effects(*cb.entries)) {
            const auto &ce = std::get<CounterEff>(ef.body);
            if (const auto res = world.apply_counter_delta(s, ce.counter->idx, *ce.delta)) {
                if (res->first != res->second) {
                    records.append(
                        CounterChangeRecord{condition.subject_id, suid, ce.counter->uid, res->first, res->second}
                    );
                }
            }
        }
        return {};
    }

    const DefRef availability = outcome_plan::require(prog.available);
    if (availability.uid != 0 && !serakki::condition::evaluate(availability, condition, condition_scratch_).active)
        return {};
    outcome_plan::select(prog, context, random, condition_scratch_, plan_scratch_, attempt_plan_);
    if (attempt_plan_.effects.empty()) return {};

    // Fast path for pure direct-counter sequences (no rollback needed if unheld).
    if (prog.fast_direct_counters) {
        if (world.spaces().find(attempt_plan_.origin.space) == kNoSlot) return {};
        const Slot s = world.items().find(attempt_plan_.origin_item);
        if (s == kNoSlot || world.items().definition_index(s) != attempt_plan_.owner_def.idx) return {};
        if (world.items().hold(s) != 0) return std::unexpected(held(attempt_plan_.origin_item));
        for (const auto &ef : attempt_plan_.effects) {
            const auto &sc = std::get<outcome_plan::Counter>(ef);
            if (const auto res = world.apply_counter_delta(s, sc.counter.idx, sc.delta)) {
                if (res->first != res->second) {
                    records.append(CounterChangeRecord{sc.owner_id, sc.owner_uid, sc.counter.uid, res->first, res->second});
                }
            }
        }
        return {};
    }

    const auto rmark = records.mark();
    Savepoint sp(world);
    try {
        auto st = apply(world, records, attempt_plan_, random);
        if (st)
            sp.commit();
        else
            records.truncate(rmark);
        return st;
    } catch (...) {
        records.truncate(rmark);
        throw;
    }
}

OutcomeStatus OutcomeExecutor::apply(
    Runtime &world,
    serakki::record::Records &records,
    const outcome_plan::Plan &plan,
    RandomService &random
) {
    std::uint16_t moves = kMoveAllowance;
    return apply_with_allowance(world, records, plan, random, moves);
}

OutcomeStatus OutcomeExecutor::apply_with_allowance(
    Runtime &world,
    serakki::record::Records &records,
    const outcome_plan::Plan &plan,
    RandomService &random,
    std::uint16_t &remaining_moves
) {
    if (plan.effects.empty()) return {};
    const auto &spaces = world.spaces();
    const Slot origin_slot = spaces.find(plan.origin.space);
    if (origin_slot == kNoSlot) return {};
    const Uid home_uid = cfg_.start().current_space.uid;
    std::optional<serakki::item::replace::Replacement> last_replacement;

    for (const auto &effect : plan.effects) {
        // Retired Space slots stay reserved until the enclosing transaction settles.
        if (!spaces[origin_slot].alive) break;
        OutcomeStatus step_status = std::visit(
            [&](const auto &e) -> OutcomeStatus {
                using T = std::decay_t<decltype(e)>;

                if constexpr (std::is_same_v<T, outcome_plan::Counter>) {
                    const Slot s = world.items().find(e.owner_id);
                    if (s == kNoSlot || world.items().definition_index(s) != plan.owner_def.idx) return {};
                    if (world.items().hold(s) != 0) return std::unexpected(held(e.owner_id));
                    if (const auto res = world.apply_counter_delta(s, e.counter.idx, e.delta)) {
                        if (res->first != res->second) {
                            records.append(
                                CounterChangeRecord{e.owner_id, e.owner_uid, e.counter.uid, res->first, res->second}
                            );
                        }
                    }
                    return {};
                } else if constexpr (std::is_same_v<T, outcome_plan::Transfer>) {
                    return serakki::counter::transfer::apply(world, e, last_replacement);
                } else if constexpr (std::is_same_v<T, outcome_plan::Time>) {
                    world.set_time(e.time);
                    return {};
                } else if constexpr (std::is_same_v<T, outcome_plan::Atmosphere>) {
                    if (spaces.find(e.space) == kNoSlot) return {};
                    world.select_atmosphere(e.space, e.atmosphere_uid, e.duration_ms);
                    return {};
                } else if constexpr (std::is_same_v<T, outcome_plan::Playlist>) {
                    if (!e.playlist.found()) {
                        throw Failure(
                            WireErrorCode::invalid_runtime,
                            "Playlist Outcome references an unknown playlist."
                        );
                    }
                    world.set_playlist(e.playlist.uid);
                    return {};
                } else if constexpr (std::is_same_v<T, outcome_plan::Remove>) {
                    const Slot s = world.items().find(e.owner_id);
                    if (s == kNoSlot || world.items().definition_index(s) != plan.owner_def.idx) return {};
                    if (world.items().hold(s) != 0) return std::unexpected(held(e.owner_id));
                    const BoardLocation loc = world.items().location(s);
                    const Uid uid = world.item_uid(s);
                    records.append_item_retirement(world.retire_item_tree(s, home_uid));
                    records.append(DisappearRecord{e.owner_id, uid, loc, 0, true});
                    return {};
                } else if constexpr (std::is_same_v<T, outcome_plan::Replace>) {
                    auto replacement = serakki::item::replace::apply(world, records, e, plan.owner_def.idx);
                    if (!replacement) return std::unexpected(std::move(replacement.error()));
                    if (*replacement) last_replacement = std::move(*replacement);
                    return {};
                } else if constexpr (std::is_same_v<T, outcome_plan::Navigation>) {
                    Slot dst_slot = kNoSlot;
                    switch (e.dest.kind) {
                    case DestKind::previous:
                        if (e.dest.captured_space == 0) return {}; // No history -> valid no-op!
                        dst_slot = spaces.find(e.dest.captured_space);
                        if (dst_slot == kNoSlot) return {};
                        break;
                    case DestKind::global: {
                        auto target_space = serakki::space::destination::ensure(world, records, e.dest.space, 0);
                        if (!target_space) return std::unexpected(std::move(target_space.error()));
                        dst_slot = *target_space;
                        break;
                    }
                    case DestKind::inventory: {
                        auto target_space = serakki::space::destination::ensure(
                            world, records, e.dest.space, e.dest.owner_id
                        );
                        if (!target_space) return std::unexpected(std::move(target_space.error()));
                        dst_slot = *target_space;
                        if (dst_slot == kNoSlot) return {};
                        break;
                    }
                    case DestKind::parent:
                        return {};
                    }
                    if (dst_slot != kNoSlot) {
                        const Identity prev = world.current_space();
                        const Identity next = spaces[dst_slot].id;
                        if (prev != next) {
                            world.set_current_space(next);
                            records.append(NavigationRecord{prev, next, 0});
                        }
                    }
                    return {};
                } else if constexpr (std::is_same_v<T, outcome_plan::Reset>) {
                    if (!e.new_def.found()) {
                        return std::unexpected(space_err(0, e.new_def.uid, "Reset Space definition is missing."));
                    }
                    Slot tgt_slot = kNoSlot;
                    if (e.target_global_def.uid != 0) {
                        if (!e.target_global_def.found()) {
                            return std::unexpected(
                                space_err(0, e.target_global_def.uid, "Reset target Space definition is missing.")
                            );
                        }
                        tgt_slot = spaces.find(0, e.target_global_def.uid);
                        if (tgt_slot == kNoSlot) {
                            return std::unexpected(
                                space_err(0, e.target_global_def.uid, "Reset target Space is not initialized.")
                            );
                        }
                    } else {
                        tgt_slot = spaces.find(e.target_space_id);
                        if (tgt_slot == kNoSlot) return {}; // Origin inventory already destroyed -> skip
                    }
                    world.reset_space(tgt_slot, e.new_def.idx, records, home_uid);
                    return {};
                } else if constexpr (std::is_same_v<T, serakki::move::Selection>) {
                    return serakki::move::execute(
                        world, records, e, plan.population_mark, random, remaining_moves,
                        routing_scratch_, condition_scratch_, plan_scratch_, *this
                    );
                } else if constexpr (std::is_same_v<T, outcome_plan::Order>) {
                    if (e.is_self) {
                        const Slot s = world.items().find(e.self_id);
                        if (s == kNoSlot || world.items().definition_index(s) != plan.owner_def.idx) return {};
                        const DefIdx ridx = cfg_.find_recipe(world.items().definition_index(s), e.recipe_uid);
                        if (ridx == kNoDef)
                            throw Failure(WireErrorCode::order_reference, "Order recipe missing.");
                        serakki::condition::Context context{
                            world, plan.population_mark, plan.self_mark, plan.context_mark, s, e.self_id, plan.origin,
                            {cfg_.item(world.items().definition_index(s)).uid, world.items().definition_index(s)},
                        };
                        auto st = prod_.start(world, records, s, ridx, context);
                        if (!st) return std::unexpected(OutcomeRefusal{OrderRefusal{}, "order-unavailable"});
                        return {};
                    }
                    for (std::uint32_t index = 0; index < e.candidate_count; ++index) {
                        const auto &candidate = plan.order_candidates[e.candidate_begin + index];
                        const Slot live = world.items().find(candidate.id);
                        if (live == kNoSlot || world.items().definition_index(live) != candidate.definition_index)
                            continue;
                        const DefIdx ridx = cfg_.find_recipe(candidate.definition_index, e.recipe_uid);
                        if (ridx == kNoDef) continue;
                        serakki::condition::Context context{
                            world, plan.population_mark, plan.population_mark, plan.population_mark,
                            kNoSlot, candidate.id, candidate.location,
                            {cfg_.item(candidate.definition_index).uid, candidate.definition_index},
                        };
                        auto st = prod_.start(world, records, live, ridx, context);
                        if (st) return {};
                    }
                    return std::unexpected(OutcomeRefusal{OrderRefusal{}, "order-unavailable"});
                } else if constexpr (std::is_same_v<T, outcome_plan::Placement>) {
                    return serakki::outcome::placement::apply(
                        world, records, e, plan.owner_def.idx, random, placement_scratch_
                    );
                }
            },
            effect
        );
        if (!step_status) return step_status;
    }

    return {};
}

} // namespace neon
