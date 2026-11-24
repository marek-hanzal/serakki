#pragma once

#include "item-reference/schema/board.hpp"
#include "presentation-fact/schema/origin.hpp"

#include <optional>

namespace serakki::presentation::fact {

    /*
     * An Item appeared at a destination that the next Board may render.
     */
    struct Placement {
        /* Exact Item and destination to match against the current actor. */
        serakki::item::reference::Board item{};

        /* Starting point when the placing command had a captured origin. */
        std::optional<Origin> origin;
    };

} // namespace serakki::presentation::fact
