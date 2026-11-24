#pragma once

namespace serakki::config {
    struct Config;
}

namespace serakki::location {
    struct Location;
}

namespace serakki::space::runtime {
    struct SpaceRuntime;
}

namespace serakki::condition {

    struct Pattern;

    /*
     * Tests the cells around an origin already admitted within the context
     * Board's dimensions. This bounds the bit shifts in the occupancy path.
     * The Space comes from the population snapshot. Cells outside that Board
     * and cells in a missing Space are empty.
     */
    [[nodiscard]] bool pattern(
        const Pattern &pattern,
        const serakki::location::Location &origin,
        const serakki::space::runtime::SpaceRuntime *space,
        const serakki::config::Config &config
    ) noexcept;

} // namespace serakki::condition
