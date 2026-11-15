#include "outcome/service/execute_table.hpp"

#include "atmosphere/service/runtime.hpp"
#include "counter/service/apply_change.hpp"
#include "engine_profile/service/engine_profile.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "item_move/service/apply_move.hpp"
#include "outcome/service/apply_drop.hpp"
#include "outcome/service/apply_lifecycle.hpp"
#include "outcome/service/order_outcome.hpp"
#include "space/service/reset_space.hpp"
#include "space/service/resolve_space_instance.hpp"

#include <algorithm>
#include <type_traits>

namespace serakki {
namespace {

void append_facts(RuntimeDraft &draft, std::pmr::vector<EngineFact> facts) {
    draft.facts.insert(draft.facts.end(), std::make_move_iterator(facts.begin()),
                       std::make_move_iterator(facts.end()));
}

OutcomeStatus transfer_counter(RuntimeDraft &draft, const ResolvedCounterTransfer &transfer,
                               const std::optional<LifecycleReplacement> &replacement,
                               const GameConfig &) {
    if (!replacement || replacement->source->item.id != transfer.owner_item_id)
        return {};
    const auto &source = replacement->source->counters;
    const auto counter = std::ranges::find(source, transfer.counter_uid, &CounterReceipt::uid);
    if (counter == source.end())
        return {};
    const auto handle = draft.state.find_item(replacement->successor_id);
    if (!handle)
        return {};
    auto item = draft.state.item(*handle);
    if (auto available = check_available(item); !available)
        return available;
    if (item.has_counters()) {
        for (std::size_t offset = 0; offset < item.counters.count; ++offset) {
            const auto index = item.counters.begin + offset;
            const auto &existing = draft.state.counters.at(index);
            if (existing.uid != transfer.counter_uid)
                continue;
            if (existing.state != counter->state) {
                draft.state.counters.set(index, *counter);
                draft.touch();
            }
            return {};
        }
    }
    std::pmr::vector<CounterReceipt> counters{draft.memory().get()};
    counters.reserve(static_cast<std::size_t>(item.counters.count) + 1);
    if (item.has_counters()) {
        for (std::size_t offset = 0; offset < item.counters.count; ++offset)
            counters.push_back(draft.state.counters.at(item.counters.begin + offset));
    }
    const auto position =
        std::ranges::lower_bound(counters, transfer.counter_uid, {}, &CounterReceipt::uid);
    counters.insert(position, *counter);
    const auto range = draft.state.counters.allocate(counters);
    if (item.has_counters())
        draft.state.counters.release(item.counters);
    item.counters = range;
    item.flags |= RuntimeItem::counters_present;
    write_item(draft, *handle, item);
    return {};
}

void navigate(RuntimeDraft &draft, RuntimeId space) {
    if (draft.state.space_definition(space).present() && draft.state.current_space != space) {
        draft.state.current_space = space;
        draft.touch();
    }
}

} // namespace

OutcomeStatus execute_table(RuntimeDraft &draft, const PreparedTable &table,
                            const GameConfig &config, RuntimeIdAllocator &identity,
                            ConditionEvaluator &conditions, MaterialAllocationScratch &materials,
                            MovePathScratch &moves, SeededRandom &random, EngineProfile *profile,
                            std::uint64_t tick) {
    ProfileScope scope{profile, ProfileOperation::outcome, tick};
    std::uint16_t remaining_moves = 128;
    std::optional<LifecycleReplacement> replacement;
    std::uint64_t applied = 0;
    for (const auto &outcome : table.outcomes) {
        if (!draft.state.space_definition(table.origin.space).present())
            break;
        if (!draft.state.space_definition(table.placement_origin.space).present())
            continue;
        ++applied;
        try {
            auto status = std::visit(
                [&](const auto &value) -> OutcomeStatus {
                    using Outcome = std::decay_t<decltype(value)>;
                    if constexpr (std::is_same_v<Outcome, ResolvedCounter>) {
                        const auto owner = draft.state.find_item(value.item_id, value.item_uid);
                        return owner ? apply_counter_change(draft, *owner, value.counter_uid,
                                                            value.delta, config, identity)
                                     : OutcomeStatus{};
                    } else if constexpr (std::is_same_v<Outcome, ResolvedCounterTransfer>) {
                        return transfer_counter(draft, value, replacement, config);
                    } else if constexpr (std::is_same_v<Outcome, ResolvedTime>) {
                        if (draft.state.time != value.time) {
                            draft.state.time = value.time;
                            draft.touch();
                        }
                    } else if constexpr (std::is_same_v<Outcome, ResolvedPlaylist>) {
                        if (draft.state.current_playlist_uid != value.playlist_uid) {
                            draft.state.current_playlist_uid = value.playlist_uid;
                            draft.touch();
                        }
                    } else if constexpr (std::is_same_v<Outcome, ResolvedAtmosphere>) {
                        if (draft.state.space_definition(value.space).present())
                            transition_atmosphere(draft, value.space, value.atmosphere_uid,
                                                  value.duration, config);
                    } else if constexpr (std::is_same_v<Outcome, ResolvedRemove>) {
                        return remove_self(draft, value.owner_item_id, config);
                    } else if constexpr (std::is_same_v<Outcome, ResolvedReplace>) {
                        auto result = replace_self(draft, value.owner_item_id, value.item_uid,
                                                   config, identity);
                        if (!result)
                            return std::unexpected{std::move(result.error())};
                        auto &receipt = *result;
                        if (receipt)
                            replacement = std::move(*receipt);
                    } else if constexpr (std::is_same_v<Outcome, ResolvedOrder>) {
                        return apply_order(draft, value, table, config, identity, conditions,
                                           materials, profile);
                    } else if constexpr (std::is_same_v<Outcome, ResolvedMove>) {
                        return apply_move(draft, value, table.condition_snapshot, config, identity,
                                          conditions, materials, moves, random, remaining_moves,
                                          profile, tick);
                    } else if constexpr (std::is_same_v<Outcome, ResolvedItemDrop>) {
                        return apply_item_drop(draft, value, table.placement_origin,
                                               table.origin_item_id, config, identity, random);
                    } else if constexpr (std::is_same_v<Outcome, ResolvedSelfDrop>) {
                        return apply_self_drop(draft, value, table.placement_origin, config,
                                               identity, random);
                    } else if constexpr (std::is_same_v<Outcome, ResolvedSpaceOutcome>) {
                        if (!value.space_uid.present()) {
                            navigate(draft, value.space);
                            return {};
                        }
                        auto result =
                            resolve_space_instance(draft, value.space_uid, {}, config, identity);
                        if (!result)
                            return std::unexpected{std::move(result.error())};
                        auto &space = *result;
                        if (!space)
                            throw std::logic_error("A global Space cannot have a retired owner");
                        navigate(draft, space->space);
                        append_facts(draft, std::move(space->facts));
                    } else if constexpr (std::is_same_v<Outcome, ResolvedInventory>) {
                        auto result = resolve_space_instance(draft, value.space_uid,
                                                             value.owner_item_id, config, identity);
                        if (!result)
                            return std::unexpected{std::move(result.error())};
                        auto &space = *result;
                        if (space) {
                            navigate(draft, space->space);
                            append_facts(draft, std::move(space->facts));
                        }
                    } else if constexpr (std::is_same_v<Outcome, ResolvedSpaceReset>) {
                        const auto *target = value.target_space_uid.present()
                                                 ? draft.state.find_space(0, value.target_space_uid)
                                                 : draft.state.space(value.space);
                        if (!target)
                            return std::unexpected{OutcomeFailure{
                                SpaceNotFoundFailure{value.space, value.target_space_uid},
                                "Reset target Space is missing."}};
                        const auto space = target->id;
                        auto facts =
                            reset_space(draft, space, value.space_uid, {}, config, identity);
                        if (!facts)
                            return std::unexpected{std::move(facts.error())};
                        append_facts(draft, std::move(*facts));
                    } else {
                        static_assert(std::is_same_v<Outcome, void>,
                                      "Unhandled Outcome application");
                    }
                    return {};
                },
                outcome);
            if (!status) {
                scope.work_units(applied);
                return status;
            }
        } catch (const EngineError &error) {
            if (!error.block())
                throw;
            scope.work_units(applied);
            return std::unexpected{*error.block()};
        }
    }
    scope.work_units(applied);
    return {};
}

} // namespace serakki
