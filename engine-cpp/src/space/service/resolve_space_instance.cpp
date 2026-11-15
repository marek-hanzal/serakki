#include "space/service/resolve_space_instance.hpp"
#include "game_config/schema/game_config.hpp"
#include "game_runtime/service/item_storage.hpp"

namespace serakki {
std::expected<std::optional<ResolvedSpace>, OutcomeFailure>
resolve_space_instance(RuntimeDraft &draft, Symbol space_uid, RuntimeId owner_id,
                       const GameConfig &config, RuntimeIdAllocator &identity) {
    if (!config.space(space_uid))
        return std::unexpected{
            OutcomeFailure{SpaceNotFoundFailure{0, space_uid}, "Space definition is missing."}};
    const auto owner = owner_id ? draft.state.find_item(owner_id) : std::nullopt;
    if (owner_id && !owner)
        return std::optional<ResolvedSpace>{};
    ResolvedSpace result(draft.memory().get());
    if (const auto *existing = draft.state.find_space(owner_id, space_uid)) {
        result.space = existing->id;
        return std::optional{std::move(result)};
    }
    if (owner) {
        if (auto available = check_available(draft.state.item(*owner)); !available)
            return std::unexpected{std::move(available.error())};
    }
    // Row identity precedes every board Item/revision allocation, including lazy rooms.
    const auto id = identity.issue();
    draft.state.spaces.push_back({id, owner_id, space_uid, space_uid});
    draft.touch();
    auto reset = reset_space(draft, id, space_uid, owner_id, config, identity);
    if (!reset)
        return std::unexpected{std::move(reset.error())};
    if (owner_id) {
        if (const auto live = draft.state.find_item(owner_id)) {
            auto updated = draft.state.item(*live);
            updated.revision = identity.issue();
            write_item(draft, *live, updated);
        }
    }
    result.space = id;
    result.facts = std::move(*reset);
    return std::optional{std::move(result)};
}
} // namespace serakki
