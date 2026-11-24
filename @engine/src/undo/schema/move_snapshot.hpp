#pragma once

#include "location/schema/coordinate.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::undo {

    /*
     * The prior Board location and list neighbors for a cross-Space move.
     * A pinned read exchanges them with the draft values for replay.
     */
    struct MoveSnapshot {
        serakki::slot::Slot old_space = slot::kNoSlot;
        serakki::slot::Slot old_prev = slot::kNoSlot;
        serakki::slot::Slot old_next = slot::kNoSlot;
        serakki::location::Coordinate old_x = 0;
        serakki::location::Coordinate old_y = 0;
    };

} // namespace serakki::undo
