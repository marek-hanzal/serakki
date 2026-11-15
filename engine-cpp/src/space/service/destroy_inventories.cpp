#include "space/service/destroy_inventories.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_runtime/service/capture_terminal_item.hpp"
#include "game_runtime/service/item_storage.hpp"
#include <algorithm>
#include <unordered_set>

namespace serakki {
InventoryDestruction destroy_inventories(RuntimeDraft &draft,
                                         std::span<const std::shared_ptr<const CapturedItem>> roots,
                                         const GameConfig &config) {
    InventoryDestruction result(draft.memory().get());
    std::pmr::unordered_set<RuntimeId> owners(draft.memory().get()), rooms(draft.memory().get());
    for (const auto &root : roots)
        owners.insert(root->item.id);
    for (;;) {
        const auto count = rooms.size();
        for (std::size_t index = 0; index < draft.state.spaces.size(); ++index) {
            const auto &row = draft.state.spaces.at(index);
            if (row.owner_id && owners.contains(row.owner_id))
                rooms.insert(row.id);
        }
        if (rooms.size() == count)
            break;
        for (std::size_t index = 0; index < draft.state.item_count(); ++index) {
            const auto &item = draft.state.item(index);
            if (rooms.contains(item.space))
                owners.insert(item.id);
        }
    }
    if (rooms.empty())
        return result;
    for (std::size_t index = 0; index < draft.state.item_count();) {
        const auto &item = draft.state.item(index);
        if (rooms.contains(item.space)) {
            result.removed.push_back(
                capture_terminal_item(item, draft.state, config, draft.memory()));
            retire_item(draft, index);
        } else
            ++index;
    }
    for (std::size_t index = 0; index < draft.state.jobs.size();) {
        if (owners.contains(draft.state.jobs.at(index).owner_item_id)) {
            draft.state.jobs.erase_at(index);
            draft.touch();
        } else
            ++index;
    }
    if (rooms.contains(draft.state.previous_space)) {
        draft.state.previous_space = 0;
        draft.touch();
    }
    if (rooms.contains(draft.state.current_space)) {
        const auto *home = draft.state.find_space(0, config.start().current_space_uid);
        if (!home)
            throw std::logic_error("Started world lost global home Space.");
        result.evacuation =
            CurrentSpaceChanged{draft.state.current_space, home->id,
                                draft.state.space_definition(draft.state.current_space)};
        draft.state.current_space = home->id;
        draft.touch();
    }
    for (std::size_t index = 0; index < draft.state.spaces.size();) {
        if (rooms.contains(draft.state.spaces.at(index).id)) {
            draft.state.spaces.erase_at(index);
            draft.touch();
        } else
            ++index;
    }
    for (std::size_t index = 0; index < draft.state.atmospheres.size();) {
        if (rooms.contains(draft.state.atmospheres.at(index).space)) {
            draft.state.atmospheres.erase_at(index);
            draft.touch();
        } else
            ++index;
    }
    return result;
}
} // namespace serakki
