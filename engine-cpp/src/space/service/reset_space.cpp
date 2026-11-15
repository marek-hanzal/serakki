#include "space/service/reset_space.hpp"

#include "game_config/service/read_prepared.hpp"
#include "game_persistence/service/write_state.hpp"
#include "game_runtime/service/capture_terminal_item.hpp"
#include "game_runtime/service/create_runtime_item.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "space/service/destroy_inventories.hpp"

#include <string_view>
#include <unordered_set>

namespace serakki {
std::expected<std::pmr::vector<EngineFact>, OutcomeFailure>
reset_space(RuntimeDraft &draft, RuntimeId space, Symbol space_uid, RuntimeId,
            const GameConfig &config, RuntimeIdAllocator &identity) {
    const auto *definition = config.space(space_uid);
    if (!definition)
        return std::unexpected{
            OutcomeFailure{SpaceNotFoundFailure{{}, space_uid}, "Space definition is missing."}};
    if (!draft.state.space(space))
        return std::unexpected{
            OutcomeFailure{SpaceNotFoundFailure{space, {}}, "Space instance is missing."}};
    const auto &board = read_prepared(definition->board, config);
    std::pmr::vector<std::shared_ptr<const CapturedItem>> removed(draft.memory().get());
    std::pmr::unordered_set<RuntimeId> discarded(draft.memory().get());
    for (std::size_t ordinal = 0; ordinal < draft.state.item_count(); ++ordinal) {
        const auto &item = draft.state.item(ordinal);
        if (item.space == space) {
            removed.push_back(capture_terminal_item(item, draft.state, config, draft.memory()));
            discarded.insert(removed.back()->item.id);
        }
    }
    for (std::size_t ordinal = 0; ordinal < draft.state.item_count();) {
        if (discarded.contains(draft.state.item(ordinal).id))
            retire_item(draft, ordinal);
        else
            ++ordinal;
    }
    RuntimeId canonical_space = space;
    for (std::size_t index = 0; index < draft.state.spaces.size(); ++index) {
        if (draft.state.spaces.at(index).id == space)
            canonical_space = draft.state.spaces.at(index).id;
    }
    for (const auto &cell : board) {
        auto item = create_runtime_item(draft, cell.item_uid, {canonical_space, cell.position},
                                        config, identity);
        static_cast<void>(append_item(draft, item));
    }
    for (std::size_t index = 0; index < draft.state.jobs.size();) {
        if (discarded.contains(draft.state.jobs.at(index).owner_item_id)) {
            draft.state.jobs.erase_at(index);
            draft.touch();
        } else
            ++index;
    }
    for (std::size_t index = 0; index < draft.state.atmospheres.size();) {
        if (draft.state.atmospheres.at(index).space == space) {
            draft.state.atmospheres.erase_at(index);
            draft.touch();
        } else
            ++index;
    }
    bool updated = false;
    for (std::size_t index = 0; index < draft.state.spaces.size(); ++index) {
        if (draft.state.spaces.at(index).id == space) {
            auto row = draft.state.spaces.at(index);
            row.active_def = space_uid;
            draft.state.spaces.set(index, row);
            updated = true;
            break;
        }
    }
    if (!updated)
        throw std::logic_error("Reset lost its canonical Space row.");
    draft.touch();
    auto destroyed = destroy_inventories(draft, removed, config);
    removed.insert(removed.end(), std::make_move_iterator(destroyed.removed.begin()),
                   std::make_move_iterator(destroyed.removed.end()));
    std::pmr::vector<EngineFact> facts(draft.memory().get());
    if (destroyed.evacuation)
        facts.emplace_back(GameEvent{*destroyed.evacuation});
    for (auto &item : removed)
        facts.emplace_back(GameEvent{ItemRemoved{std::move(item)}});
    facts.emplace_back(GameEvent{SpaceReset{canonical_space, space_uid}});
    return facts;
}
} // namespace serakki
