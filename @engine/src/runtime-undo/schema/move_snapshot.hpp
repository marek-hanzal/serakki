#pragma once

#include "kernel/types.hpp"
#include "location/schema/coordinate.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::runtime::undo {

/*
 * The prior Board location and list neighbors for a cross-Space move.
 * A pinned read exchanges them with the draft values for replay.
 */
struct MoveSnapshot {
    serakki::slot::Slot old_space = neon::kNoSlot;
    serakki::slot::Slot old_prev = neon::kNoSlot;
    serakki::slot::Slot old_next = neon::kNoSlot;
    serakki::location::Coordinate old_x = 0;
    serakki::location::Coordinate old_y = 0;
};

}
