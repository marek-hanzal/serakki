#pragma once

#include "location/schema/coordinate.hpp"

namespace serakki::location {

/**
 * Zero-based column and row of a cell in a coordinate system supplied by
 * the caller. Grid algorithms use this pair for masks, distances and paths.
 * A Board location combines it with the identity of the Space instance.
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

}
