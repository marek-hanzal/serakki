#include "item_placement/service/read_geometry.hpp"

#include "game_config/schema/game_config.hpp"

namespace serakki {
std::expected<BoardGeometry, OutcomeFailure>
read_geometry(const RuntimeState &state, RuntimeId space, const GameConfig &config) {
    const auto uid = state.space_definition(space);
    const auto *definition = config.space(uid);
    if (!definition) {
        return std::unexpected{OutcomeFailure{SpaceNotFoundFailure{space, uid},
                                              "Space has no active Board geometry."}};
    }
    return definition->geometry();
}

bool is_free_cell(const RuntimeState &state, RuntimeId space, Position position,
                  RuntimeId except_item_id) {
    if (except_item_id == 0) {
        const auto board = state.prepared_board_occupancy(space);
        if (board && board->geometry.is_cell(position))
            return (board->rows[static_cast<std::size_t>(position.y)] &
                    (std::uint64_t{1} << position.x)) == 0;
    }
    for (std::size_t ordinal = 0; ordinal < state.item_count(); ++ordinal) {
        const auto &item = state.item(ordinal);
        if (item.space == space && item.position() == position &&
            (!(except_item_id != 0) || item.id != except_item_id))
            return false;
    }
    return true;
}
} // namespace serakki
