#pragma once

#include "grid-position/schema/position.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::outcome::placement {

    /*
     * Live destination used to plan cells for one Placement effect. The
     * resolved slot addresses the active Board even after earlier effects
     * initialized or reset it.
     */
    struct Target {
        /* Space slot used for placement and the subsequent writes. */
        serakki::slot::Slot space_slot = slot::kNoSlot;

        /* Drop search origin, clamped by the planner to the active Board. */
        serakki::grid::Position anchor{};
    };

} // namespace serakki::outcome::placement
