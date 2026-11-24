#pragma once

#include "config/schema/slice.hpp"

#include <cstdint>

namespace serakki::condition {

    /*
     * A spatial rule around a Board origin. The masks let occupancy-only
     * rules run without inspecting the definitions of neighboring Items.
     */
    struct Pattern {
        /* Entries to check individually when a rule names an Item or Group. */
        config::Slice cells{};

        /* Bits in the 3 by 3 window that require any occupant. */
        std::uint16_t required_mask = 0;

        /* Bits in the same window that must have no occupant. */
        std::uint16_t empty_mask = 0;

        /* True when the two masks fully describe the rule. */
        bool occupancy_only = false;
    };

} // namespace serakki::condition
