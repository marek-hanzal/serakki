#pragma once

#include "location/schema/coordinate.hpp"

namespace serakki::location {

    /**
     * Zero-based column and row of a cell in a coordinate system supplied by
     * the caller. Grid algorithms use this pair for masks, distances and paths.
     * A Board location extends these coordinates with the identity of its Space.
     */
    struct Location {
        /**
         * Column within the grid. It selects a cell within the row at y.
         */
        Coordinate x = 0;

        /**
         * Row within the grid. It selects the row for layout and occupancy tests.
         */
        Coordinate y = 0;

        friend constexpr bool operator==(Location, Location) noexcept = default;
    };

} // namespace serakki::location
