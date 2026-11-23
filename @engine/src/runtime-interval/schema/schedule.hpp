#pragma once

#include "timing-wheel/schema/wheel.hpp"
#include "slot/schema/slot_vector.hpp"

namespace serakki::runtime::interval {

/*
 * Schedules each Item at its earliest Interval deadline. The Item columns
 * own individual deadlines. Undo batches repairs by Item before using the
 * wheel again.
 */
struct Schedule {
    timing::wheel::Wheel wheel;
    serakki::slot::SlotVector dirty_slots;
};

}
