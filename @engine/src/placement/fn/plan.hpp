#pragma once

#include "grid-position/schema/position.hpp"

#include <cstdint>
#include <optional>
#include <span>

namespace serakki::random {
    struct State;
}

namespace serakki::space {
    struct Definition;
}

namespace serakki::space::runtime {
    struct SpaceRuntime;
}

namespace serakki::placement {

    enum class Kind : std::uint8_t;

    struct Scratch;

    /*
     * Plans distinct cells on space's active Board using its compiled definition.
     * Drop visits cells by Manhattan distance from anchor, clamped to the Board.
     * Random draws an enabled anchor per Item. Ties go by row, then column.
     * Supply ignored_location when moving the Item that occupies that cell on
     * this Board, so the plan can place it back in its current cell.
     * Insufficient capacity returns nullopt before drawing any anchors. Consume
     * the returned cells before reusing or destroying scratch.
     */
    [[nodiscard]] std::optional<std::span<const serakki::grid::Position>> plan(
        const serakki::space::runtime::SpaceRuntime &space,
        const serakki::space::Definition &definition,
        serakki::grid::Position anchor,
        Kind kind,
        std::uint64_t quantity,
        std::optional<serakki::grid::Position> ignored_location,
        serakki::random::State &random,
        Scratch &scratch
    );

} // namespace serakki::placement
