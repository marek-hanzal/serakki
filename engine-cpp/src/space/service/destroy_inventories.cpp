#include "space/service/destroy_inventories.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_runtime/service/capture_terminal_item.hpp"
#include "game_runtime/service/item_storage.hpp"

#include <string_view>
#include <unordered_set>

namespace serakki {
InventoryDestruction destroy_inventories(RuntimeDraft &draft,
                                         std::span<const std::shared_ptr<const CapturedItem>> roots,
                                         const GameConfig &config) {
    InventoryDestruction result(draft.memory().get());
    // Owning handles keep keys valid while canonical bindings/Items are retired.
    std::pmr::vector<IdentityText> rooms(draft.memory().get());
    const auto add_room = [&](const IdentityText &room) {
        if (std::ranges::find(rooms, room) == rooms.end())
            rooms.push_back(room);
    };
    for (const auto &root : roots) {
        for (const auto &binding : root->inventories)
            add_room(binding.instance);
    }
    if (rooms.empty())
        return result;
    for (;;) {
        const auto count = rooms.size();
        for (std::size_t ordinal = 0; ordinal < draft.state.item_count(); ++ordinal) {
            const auto &item = draft.state.item(ordinal);
            if (std::ranges::find(rooms, item.space) == rooms.end() || !item.has_inventories())
                continue;
            for (std::size_t offset = 0; offset < item.inventories.count; ++offset) {
                add_room(draft.state.inventories
                             .at(static_cast<std::size_t>(item.inventories.begin) + offset)
                             .instance);
            }
        }
        if (rooms.size() == count)
            break;
    }
    std::pmr::unordered_set<std::string_view> discarded(draft.memory().get());
    for (std::size_t ordinal = 0; ordinal < draft.state.item_count(); ++ordinal) {
        const auto &item = draft.state.item(ordinal);
        if (std::ranges::find(rooms, item.space) != rooms.end()) {
            result.removed.push_back(
                capture_terminal_item(item, draft.state, config, draft.memory()));
            discarded.insert(result.removed.back()->item.id.text());
        }
    }
    for (std::size_t ordinal = 0; ordinal < draft.state.item_count();) {
        if (discarded.contains(draft.state.item(ordinal).id.text()))
            retire_item(draft, ordinal);
        else
            ++ordinal;
    }
    for (std::size_t index = 0; index < draft.state.jobs.size();) {
        if (discarded.contains(draft.state.jobs.at(index).owner_item_id.text())) {
            draft.state.jobs.erase_at(index);
            draft.touch();
        } else
            ++index;
    }
    if (draft.state.previous_space.present() &&
        std::ranges::find(rooms, draft.state.previous_space) != rooms.end()) {
        draft.state.previous_space = {};
        draft.touch();
    }
    if (std::ranges::find(rooms, draft.state.current_space) != rooms.end()) {
        result.evacuation = CurrentSpaceChanged{
            draft.state.current_space,
            IdentityText(config.symbols().text(config.home_instance()), draft.memory()),
            draft.state.space_definition(draft.state.current_space)};
        draft.state.current_space = result.evacuation->current_space;
        draft.touch();
    }
    for (std::size_t index = 0; index < draft.state.spaces.size();) {
        if (std::ranges::find(rooms, draft.state.spaces.at(index).id) != rooms.end()) {
            draft.state.spaces.erase_at(index);
            draft.touch();
        } else
            ++index;
    }
    for (std::size_t index = 0; index < draft.state.atmospheres.size();) {
        if (std::ranges::find(rooms, draft.state.atmospheres.at(index).space) != rooms.end()) {
            draft.state.atmospheres.erase_at(index);
            draft.touch();
        } else
            ++index;
    }
    return result;
}
} // namespace serakki
