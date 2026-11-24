#pragma once

#include <cstdint>

namespace serakki::board {

    /*
     * Maximum width and height of an authored Board in cells. A row mask can
     * represent every column, and fixed workspaces need only this many rows.
     */
    inline constexpr std::uint32_t kMaxDimension = 64;

} // namespace serakki::board
