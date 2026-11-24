#pragma once

#include "grid-position/schema/position.hpp"
#include "location/schema/location.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::routing {

    /*
     * One step on the moving Item's Board. The executor uses it to relocate
     * the Item or to apply the contact at the selected cell.
     */
    struct Step {
        /*
         * Destination of this step, even when the eventual target is farther away.
         */
        serakki::grid::Position cell{};

        /*
         * Slot of the occupant to contact. kNoSlot means the cell is free.
         */
        serakki::slot::Slot contact_slot = slot::kNoSlot;
    };

} // namespace serakki::routing
