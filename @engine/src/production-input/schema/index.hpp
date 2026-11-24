#pragma once

#include <cstddef>
#include <limits>

namespace serakki::production::input {

    /*
     * Position of a material input in authored Recipe order. Shortage reports
     * use the same index so callers can identify the input that blocked start.
     */
    using Index = std::size_t;

    /*
     * Marks an unassigned source or the root of a reassignment path.
     */
    inline constexpr Index kAbsent = std::numeric_limits<Index>::max();

} // namespace serakki::production::input
