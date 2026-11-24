#pragma once

#include "board/constant/max_dimension.hpp"

#include <array>
#include <cstdint>
#include <limits>

namespace serakki::board {

    /*
     * Bit masks indexed by row. Bit x in row y describes cell (x, y), so layout,
     * occupancy and the search workspaces can combine masks directly.
     */
    using Rows = std::array<std::uint64_t, kMaxDimension>;
    static_assert(kMaxDimension <= std::numeric_limits<Rows::value_type>::digits);

} // namespace serakki::board
