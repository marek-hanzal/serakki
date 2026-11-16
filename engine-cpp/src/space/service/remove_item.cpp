#include "space/service/remove_item.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/service/capture_terminal_item.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "space/service/destroy_inventories.hpp"

#include <array>

namespace serakki {
std::expected<std::pmr::vector<EngineFact>, OutcomeFailure>
remove_item(RuntimeDraft &draft, RuntimeId item_id, const GameConfig &config) {
    for (std::size_t index = 0; index < draft.state.jobs.size(); ++index) {
        if (draft.state.jobs.at(index).owner_item_id == item_id) {
            return std::unexpected{OutcomeFailure{JobOwnerBusyFailure{item_id, draft.state.jobs},
                                                  "Material owns active work."}};
        }
    }
    const auto handle = draft.state.find_item(item_id);
    if (!handle) {
        throw EngineError::missing_item(item_id, "The selected Item no longer exists.");
    }
    const auto root =
        capture_terminal_item(draft.state.item(*handle), draft.state, config, draft.memory());
    retire_item_identity(draft, root->item.id);
    const std::array roots{root};
    auto destruction = destroy_inventories(draft, roots, config);
    std::pmr::vector<EngineFact> facts(draft.memory().get());
    if (destruction.evacuation)
        facts.emplace_back(GameEvent{*destruction.evacuation});
    facts.emplace_back(GameEvent{ItemRemoved{root}});
    for (auto &item : destruction.removed)
        facts.emplace_back(GameEvent{ItemRemoved{std::move(item)}});
    return facts;
}
} // namespace serakki
