#include "production_job/service/start_action.hpp"

#include "condition/service/evaluate_runtime_condition.hpp"
#include "game_config/schema/game_config.hpp"
#include "item_interaction/service/read_command_reference.hpp"

namespace serakki {
std::expected<RuntimeJob, LineStartFailure>
start_action(RuntimeDraft &draft, const BoardItemReference &reference, const GameConfig &config,
             RuntimeIdentity &identity, ConditionEvaluator &conditions,
             MaterialAllocationScratch &materials, EngineProfile *profile) {
    const auto owner = read_command_reference(draft.state, ItemCommandReference{reference});
    if (reference.location.space != draft.state.current_space)
        throw EngineError::domain(DomainTag::board_item_reference_conflict,
                                  {{"itemId", owner.id.text()}},
                                  "The Item is no longer in the active Space.");
    const auto *definition = config.item(owner.item_uid);
    if (!definition)
        throw EngineError::missing_item(owner.id, "Production owner definition is missing.",
                                        config.symbols().text(owner.item_uid));
    if (!definition->production || definition->production->lines.size() != 1)
        throw EngineError::domain(DomainTag::action_line_unavailable,
                                  nlohmann::ordered_json::object(),
                                  "Action requires exactly one Production recipe.");
    const auto &line = definition->production->lines.front();
    if (line.visible.present()) {
        const ConditionContext context{draft.state, owner.item_uid, draft.state,     &owner,
                                       owner.id,    draft.state,    owner.location()};
        if (!evaluate_runtime_condition(conditions, line.visible, context, config).active)
            throw EngineError::domain(DomainTag::action_line_unavailable,
                                      nlohmann::ordered_json::object(),
                                      "The Action recipe is hidden.");
    }
    return start_line(draft, owner.id, config.symbols().text(line.uid), config, identity,
                      conditions, materials, nullptr, profile);
}
} // namespace serakki
