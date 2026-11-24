#pragma once

#include "board-location/schema/location.hpp"
#include "query/schema/reach.hpp"

#include <algorithm>
#include <cstdint>

namespace serakki::production::input {

    /*
     * Chebyshev distance within one Board for material ranking and Reach checks.
     */
    [[nodiscard]] inline std::uint8_t distance(
        serakki::board::location::Location origin,
        serakki::board::location::Location candidate
    ) noexcept {
        const auto dx = origin.x > candidate.x ? origin.x - candidate.x : candidate.x - origin.x;
        const auto dy = origin.y > candidate.y ? origin.y - candidate.y : candidate.y - origin.y;
        return static_cast<std::uint8_t>(std::max(dx, dy));
    }

    /*
     * Tests a Recipe input's Reach against a distance within the owner's Board.
     */
    [[nodiscard]] inline bool within_reach(serakki::query::Reach reach, std::uint8_t distance) noexcept {
        using serakki::query::Reach;
        switch (reach) {
        case Reach::board:
            return true;
        case Reach::self:
            return distance == 0;
        case Reach::adjacent:
            return distance == 1;
        case Reach::adjacent_or_two:
            return distance == 1 || distance == 2;
        case Reach::two:
            return distance == 2;
        case Reach::away:
            return distance != 0;
        case Reach::world:
            return true;
        }
        return false;
    }

} // namespace serakki::production::input
