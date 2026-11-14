#include "game_runtime/service/force_remove_item.hpp"

#include "game_runtime/service/item_storage.hpp"
#include "item_placement/service/read_geometry.hpp"
#include "space/service/remove_item.hpp"

namespace serakki {
OutcomeStatus force_remove_item(RuntimeDraft &draft, const IdentityText &owner_id,
                                std::optional<RuntimeItem> replacement, const GameConfig &config) {
    const auto handle = draft.state.find_item(owner_id);
    if (!handle)
        return {};
    const auto owner = draft.state.item(*handle);
    if (auto available = check_available(owner); !available)
        return available;
    auto candidate = draft.fork();
    for (std::size_t index = 0; index < candidate.state.jobs.size();) {
        const auto job = candidate.state.jobs.at(index);
        if (job.owner_item_id != owner.id) {
            ++index;
            continue;
        }
        candidate.facts.emplace_back(GameEvent{
            JobAborted{{owner.space, job.id, owner.id, owner.item_uid, job.production_uid},
                       JobAbortReason::owner_removed}});
        candidate.state.jobs.erase_at(index);
        candidate.touch();
    }
    auto removed = remove_item(candidate, owner.id, config);
    if (!removed)
        return std::unexpected{std::move(removed.error())};
    candidate.facts.insert(candidate.facts.end(), std::make_move_iterator(removed->begin()),
                           std::make_move_iterator(removed->end()));
    if (replacement) {
        const auto geometry = read_geometry(candidate.state, owner.space, config);
        if (!geometry)
            return std::unexpected{geometry.error()};
        if (replacement->location() != owner.location() || !geometry->is_cell(owner.position()) ||
            !is_free_cell(candidate.state, owner.space, owner.position())) {
            return std::unexpected{
                OutcomeFailure{PlacementUnavailableFailure{replacement->item_uid, owner.space,
                                                           Placement::drop, 1, 1},
                               "board:full"}};
        }
        candidate.facts.emplace_back(GameEvent{ItemSpawned{replacement->id, replacement->item_uid,
                                                           owner.id, replacement->location()}});
        static_cast<void>(append_item(candidate, std::move(*replacement)));
    }
    draft.adopt(std::move(candidate));
    return {};
}
} // namespace serakki
