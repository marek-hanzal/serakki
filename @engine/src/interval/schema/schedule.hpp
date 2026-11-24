#pragma once

#include "slot/schema/slot_vector.hpp"
#include "timing-wheel/schema/wheel.hpp"

namespace serakki::interval {

    /*
     * Schedules each Item at its earliest Interval deadline. The Item columns
     * own individual deadlines. Undo batches repairs by Item before using the
     * wheel again.
     */
    struct Schedule {
        timing::wheel::Wheel wheel;
        serakki::slot::SlotVector dirty_slots;
    };

} // namespace serakki::interval
