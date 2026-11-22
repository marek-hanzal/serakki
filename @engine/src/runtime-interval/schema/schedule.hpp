#pragma once

#include "kernel/timing_wheel.hpp"
#include "slot/schema/slot_vector.hpp"

namespace serakki::runtime::interval {

/*
 * Schedules each Item at its earliest Interval deadline. The Item columns
 * own individual deadlines. Undo batches repairs by Item before using the
 * wheel again.
 */
struct Schedule {
    neon::TimingWheel wheel;
    serakki::slot::SlotVector dirty_slots;
};

}
