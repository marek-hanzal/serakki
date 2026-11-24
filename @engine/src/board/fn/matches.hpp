#pragma once

#include "location/schema/coordinate.hpp"

namespace serakki::config {
    struct Config;
}

namespace serakki::selector {
    struct Selector;
}

namespace serakki::space::runtime {
    struct SpaceRuntime;
}

namespace serakki::board {

    /*
     * Applies the selector to the compiled definition occupying the cell.
     * An empty cell or a coordinate outside the Board yields false for every selector.
     */
    [[nodiscard]] bool matches(
        const serakki::space::runtime::SpaceRuntime &space,
        const serakki::config::Config &config,
        serakki::location::Coordinate x,
        serakki::location::Coordinate y,
        const serakki::selector::Selector &selector
    ) noexcept;

} // namespace serakki::board
