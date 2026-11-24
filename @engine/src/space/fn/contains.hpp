#pragma once

#include "location/schema/coordinate.hpp"
#include "space/schema/definition.hpp"

#include <cstdint>

namespace serakki::space {

    /*
     * Tests whether these coordinates designate an enabled cell of this
     * definition. A cell's occupancy belongs to the live Board.
     */
    [[nodiscard]] inline bool contains(
        const Definition &definition,
        serakki::location::Coordinate x,
        serakki::location::Coordinate y
    ) noexcept {
        return x < definition.width && y < definition.height &&
               ((definition.enabled_rows[y] & (std::uint64_t{1} << x)) != 0);
    }

} // namespace serakki::space
