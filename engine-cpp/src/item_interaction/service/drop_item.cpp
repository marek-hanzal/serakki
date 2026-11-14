#include "item_interaction/service/drop_item.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "item_apply_receive/service/apply_interaction.hpp"
#include "item_interaction/service/release_item.hpp"
#include "item_placement/service/read_geometry.hpp"
#include "runtime_identity/service/issue_identity.hpp"

#include <type_traits>

namespace serakki {
namespace {
struct DropMovePlan {
    ItemHandle source;
};
struct DropSwapPlan {
    ItemHandle source, target;
};
struct DropInteractionPlan {
    ItemHandle source, target;
    SelectedInteraction selected;
};
struct DropIgnorePlan {};
using DropPlan = std::variant<DropMovePlan, DropSwapPlan, DropInteractionPlan, DropIgnorePlan,
                              DropRejectedReason>;

template <typename Command>
DropPlan read_plan(const RuntimeState &state, const Command &command, const GameConfig &config,
                   const std::shared_ptr<RuntimeMemory> &memory) {
    const bool same_location = command.source.location == command.target.location;
    if constexpr (std::is_same_v<Command, ExactDropCommand>)
        if (same_location)
            return DropIgnorePlan{};
    const auto source_handle = state.find_item(command.source.item_id);
    if (!source_handle)
        return DropRejectedReason::stale_source;
    const auto &source = state.item(*source_handle);
    if constexpr (std::is_same_v<Command, ExactDropCommand>) {
        if (source.revision != command.source.revision)
            return DropRejectedReason::stale_source;
    } else {
        if (source.item_uid != command.source.item_uid)
            return DropRejectedReason::stale_source;
    }
    // Held admission precedes location admission in the TS player command owner.
    if (!source.is_available())
        return DropRejectedReason::blocked;
    if (source.location() != command.source.location)
        return DropRejectedReason::stale_source;
    if (same_location)
        return DropIgnorePlan{};
    const auto &location = command.target.location;
    if (!command.target.occupant) {
        if (source.space != location.space)
            return DropRejectedReason::invalid_target;
        if (!is_free_cell(state, location.space, location.position, source.id))
            return DropRejectedReason::occupied;
        const auto geometry = read_geometry(state, location.space, config);
        if (!geometry)
            throw outcome_error(geometry.error(), config, memory);
        if (!geometry->is_cell(location.position))
            return DropRejectedReason::invalid_target;
        return DropMovePlan{*source_handle};
    }
    const auto &reference = *command.target.occupant;
    const auto target_handle = state.find_item(reference.item_id);
    if (!target_handle)
        return DropRejectedReason::stale_target;
    const auto &target = state.item(*target_handle);
    if constexpr (std::is_same_v<Command, ExactDropCommand>) {
        if (target.revision != reference.revision)
            return DropRejectedReason::stale_target;
    } else {
        if (target.item_uid != reference.item_uid)
            return DropRejectedReason::stale_target;
    }
    if (!target.is_available())
        return DropRejectedReason::blocked;
    if (target.location() != location)
        return DropRejectedReason::stale_target;
    if (source.space != target.space)
        return DropRejectedReason::invalid_target;
    if (auto selected = select_interaction(source, target, config))
        return DropInteractionPlan{*source_handle, *target_handle, *selected};
    return DropSwapPlan{*source_handle, *target_handle};
}

template <typename Command>
DropRejected rejected(const Command &command, DropRejectedReason reason) {
    return {reason, command.source.item_id,
            command.target.occupant ? command.target.occupant->item_id : IdentityText{}};
}
MovedActor moved(const RuntimeItem &before, const RuntimeItem &after) {
    return {after.id, after.revision, before.location(), after.location()};
}
InteractedActor interacted(const RuntimeItem &before, const RuntimeState &state) {
    InteractedActor result{before.id, before.revision, before.location(), {}};
    if (const auto handle = state.find_item(before.id)) {
        const auto &current = state.item(*handle);
        result.current =
            CurrentActor{current.id, current.item_uid, current.revision, current.location()};
    }
    return result;
}

template <typename Command>
DropResult apply_plan(RuntimeDraft &candidate, const Command &command, const DropPlan &plan,
                      const RuntimeState &facts, const GameConfig &config,
                      RuntimeIdentity &identity, ConditionEvaluator &conditions,
                      MaterialAllocationScratch &materials, MovePathScratch &moves,
                      EngineProfile *profile, std::uint64_t tick) {
    return std::visit(
        [&](const auto &operation) -> DropResult {
            using Plan = std::decay_t<decltype(operation)>;
            if constexpr (std::is_same_v<Plan, DropRejectedReason>)
                return rejected(command, operation);
            else if constexpr (std::is_same_v<Plan, DropIgnorePlan>)
                return DropIgnored{command.source.item_id, command.source.location};
            else if constexpr (std::is_same_v<Plan, DropMovePlan>) {
                const auto source = candidate.state.item(operation.source);
                auto live = source;
                // The same-Board plan admitted geometry before narrowing. Keep the
                // registry's canonical Space handle, not the command's duplicate text.
                live.x = static_cast<std::uint8_t>(command.target.location.position.x);
                live.y = static_cast<std::uint8_t>(command.target.location.position.y);
                live.revision = IdentityText::prefixed("revision:", issue_identity(identity),
                                                       candidate.memory());
                const auto actor = moved(source, live);
                write_item_aliases(candidate, live);
                candidate.facts.emplace_back(GameEvent{ItemPlaced{
                    live.id, live.item_uid, live.id, source.location(), live.location()}});
                return DropMoved{actor};
            } else if constexpr (std::is_same_v<Plan, DropSwapPlan>) {
                const auto source = candidate.state.item(operation.source);
                const auto target = candidate.state.item(operation.target);
                auto next_source = source, next_target = target;
                next_source.space = target.space;
                next_source.x = target.x;
                next_source.y = target.y;
                next_target.space = source.space;
                next_target.x = source.x;
                next_target.y = source.y;
                next_source.revision = IdentityText::prefixed("revision:", issue_identity(identity),
                                                              candidate.memory());
                next_target.revision = IdentityText::prefixed("revision:", issue_identity(identity),
                                                              candidate.memory());
                write_item_aliases(candidate, next_source);
                write_item_aliases(candidate, next_target);
                candidate.facts.emplace_back(
                    GameEvent{ItemSwapped{source.id, target.id, source.item_uid, target.item_uid,
                                          source.location(), target.location()}});
                return DropSwapped{moved(source, next_source), moved(target, next_target)};
            } else {
                static_assert(std::is_same_v<Plan, DropInteractionPlan>);
                const auto subject_state = candidate.state;
                const auto &source = subject_state.item(operation.source);
                const auto &target = subject_state.item(operation.target);
                const auto first_fact = candidate.facts.size();
                auto status = apply_interaction(
                    candidate, {facts, subject_state, source, target, operation.selected}, config,
                    identity, conditions, materials, moves, profile, tick);
                if (!status)
                    return rejected(command, DropRejectedReason::blocked);
                const auto &header = operation.selected.header;
                candidate.facts.insert(candidate.facts.begin() +
                                           static_cast<std::ptrdiff_t>(first_fact),
                                       EngineFact{GameEvent{ItemInteracted{source.space,
                                                                           source.id,
                                                                           target.id,
                                                                           source.item_uid,
                                                                           target.item_uid,
                                                                           header.uid,
                                                                           header.on,
                                                                           {},
                                                                           {}}}});
                return DropInteracted{header.uid,
                                      header.on,
                                      interacted(source, candidate.state),
                                      {interacted(target, candidate.state), target.item_uid}};
            }
        },
        plan);
}

template <typename Command> DropResult recover(const EngineError &error, const Command &command) {
    if (error.block() || error.tag() == DomainTag::interaction_same_item)
        return rejected(command, DropRejectedReason::blocked);
    if (error.tag() == DomainTag::interaction_rule_not_found)
        return rejected(command, DropRejectedReason::invalid_target);
    if (error.tag() == DomainTag::item_not_found) {
        const auto target =
            command.target.occupant ? command.target.occupant->item_id : IdentityText{};
        return rejected(command, error.item_id() == target ? DropRejectedReason::stale_target
                                                           : DropRejectedReason::stale_source);
    }
    // Recovery runs inside the EngineError handler; preserve the original exception.
    throw;
}
} // namespace

DropResult drop_item(RuntimeDraft &draft, const DropCommand &command, const GameConfig &config,
                     RuntimeIdentity &identity, ConditionEvaluator &conditions,
                     MaterialAllocationScratch &materials, MovePathScratch &moves,
                     EngineProfile *profile, std::uint64_t tick) {
    return std::visit(
        [&](const auto &value) -> DropResult {
            auto candidate = draft.fork();
            if (value.item_hold_id.present()) {
                auto released = release_item(candidate, {value.source.item_id, value.item_hold_id});
                if (!std::holds_alternative<Released>(released))
                    return rejected(value, DropRejectedReason::stale_source);
            }
            const auto released = candidate.state;
            const bool released_changed = candidate.changed();
            auto result = [&]() -> DropResult {
                try {
                    return apply_plan(candidate, value,
                                      read_plan(candidate.state, value, config, candidate.memory()),
                                      draft.state, config, identity, conditions, materials, moves,
                                      profile, tick);
                } catch (const EngineError &error) {
                    return recover(error, value);
                }
            }();
            if (std::holds_alternative<DropMoved>(result) ||
                std::holds_alternative<DropSwapped>(result) ||
                std::holds_alternative<DropInteracted>(result))
                draft.adopt(std::move(candidate));
            else {
                draft.state = released;
                if (released_changed)
                    draft.touch();
            }
            return result;
        },
        command);
}
} // namespace serakki
