#include "game_cheat/service/spawn_item.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "game_runtime/service/create_runtime_item.hpp"
#include "game_runtime/service/item_storage.hpp"
#include "item_placement/service/read_geometry.hpp"

#include <array>
#include <cmath>
#include <tuple>

namespace serakki {
RuntimeItem spawn_cheat_item(RuntimeDraft &draft, std::string_view item_uid,
                             const std::optional<BoardLocation> &origin, bool enabled,
                             const GameConfig &config, RuntimeIdentity &identity) {
    const auto uid = config.symbols().find(item_uid);
    if (!uid || !config.item(*uid))
        throw EngineError::domain(DomainTag::item_not_found, {{"itemUid", item_uid}},
                                  "Cheat Item definition is missing.");
    if (!enabled)
        throw EngineError::domain(DomainTag::cheat_mode_disabled, nlohmann::ordered_json::object(),
                                  "Cheats are disabled.");
    auto space = origin ? origin->space : draft.state.current_space;
    auto geometry = read_geometry(draft.state, space, config);
    if (!geometry)
        throw outcome_error(std::move(geometry.error()), config, draft.memory());
    const auto anchor =
        origin ? origin->position : Position{geometry->width / 2, geometry->height / 2};
    std::array<std::uint8_t, BoardGeometry::max_side * BoardGeometry::max_side> occupied{};
    const auto width = static_cast<std::size_t>(geometry->width);
    for (std::size_t ordinal = 0; ordinal < draft.state.item_count(); ++ordinal) {
        const auto &item = draft.state.item(ordinal);
        if (item.space == space && item.x < geometry->width && item.y < geometry->height)
            occupied[static_cast<std::size_t>(item.y) * width + item.x] = 1;
    }
    std::optional<Position> chosen;
    const auto rank = [&](Position cell) {
        return std::tuple{std::abs(static_cast<double>(cell.x) - static_cast<double>(anchor.x)) +
                              std::abs(static_cast<double>(cell.y) - static_cast<double>(anchor.y)),
                          cell.y, cell.x};
    };
    for (std::uint64_t y = 0; y < geometry->height; ++y)
        for (std::uint64_t x = 0; x < geometry->width; ++x) {
            const Position cell{x, y};
            if (occupied[static_cast<std::size_t>(y) * width + static_cast<std::size_t>(x)] != 0 ||
                !geometry->is_cell(cell))
                continue;
            if (!chosen || rank(cell) < rank(*chosen))
                chosen = cell;
        }
    if (!chosen)
        throw outcome_error(
            OutcomeFailure{PlacementUnavailableFailure{*uid, space, Placement::drop, 1, 1},
                           "board:full"},
            config, draft.memory());
    for (std::size_t index = 0; index < draft.state.spaces.size(); ++index) {
        if (draft.state.spaces.at(index).id == space) {
            space = draft.state.spaces.at(index).id;
            break;
        }
    }
    auto item = create_runtime_item(draft, *uid, {space, *chosen}, config, identity);
    static_cast<void>(append_item(draft, item));
    return item;
}
} // namespace serakki
