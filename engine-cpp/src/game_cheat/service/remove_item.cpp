#include "game_cheat/service/remove_item.hpp"

#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/service/capture_terminal_item.hpp"
#include "game_runtime/service/force_remove_item.hpp"
#include "item_interaction/service/read_command_reference.hpp"

namespace serakki {
std::shared_ptr<const CapturedItem> remove_cheat_item(RuntimeDraft &draft,
                                                      const ItemCommandReference &reference,
                                                      const GameConfig &config, bool enabled) {
    if (!enabled)
        throw EngineError::domain(DomainTag::cheat_mode_disabled, nlohmann::ordered_json::object(),
                                  "Cheats are disabled.");
    const auto owner = read_command_reference(draft.state, reference);
    if (const auto *semantic = std::get_if<BoardItemReference>(&reference);
        semantic && semantic->location.space != draft.state.current_space) {
        throw EngineError::domain(DomainTag::board_item_reference_conflict,
                                  {{"itemId", owner.id.text()}},
                                  "The Item is no longer in the active Space.");
    }
    auto captured = capture_terminal_item(owner, draft.state, config, draft.memory());
    draft.facts.emplace_back(
        GameEvent{ItemDisappeared{owner.space, owner.id, owner.item_uid, owner.location()}});
    auto removed = force_remove_item(draft, owner.id, std::nullopt, config);
    if (!removed)
        throw outcome_error(std::move(removed.error()), config, draft.memory());
    return captured;
}
} // namespace serakki
