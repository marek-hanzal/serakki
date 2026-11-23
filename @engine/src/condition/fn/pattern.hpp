#pragma once

namespace neon {
class Config;
struct PatternOp;
}

namespace serakki::location {
struct Location;
}

namespace serakki::space::runtime {
struct SpaceRuntime;
}

namespace serakki::condition {

/*
 * Tests the cells around an origin already admitted within the context
 * Board's dimensions. This bounds the bit shifts in the occupancy path.
 * The Space comes from the population snapshot. Cells outside that Board
 * and cells in a missing Space are empty.
 */
[[nodiscard]] bool pattern(
    const neon::PatternOp &pattern,
    const serakki::location::Location &origin,
    const serakki::space::runtime::SpaceRuntime *space,
    const neon::Config &config
) noexcept;

}
