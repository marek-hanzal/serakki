#pragma once

#include <cstdint>

namespace serakki::location {

    /**
     * Unsigned component of a cell's position. It carries the coordinate through
     * decoding and planning until the owning grid can check its bounds.
     */
    using Coordinate = std::uint64_t;

} // namespace serakki::location
