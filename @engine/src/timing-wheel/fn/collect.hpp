#pragma once

#include "slot/schema/slot_vector.hpp"
#include "time/schema/milliseconds.hpp"

namespace serakki::timing::wheel {

    struct Wheel;

    /*
     * Advances the wheel to the current step and fills the reusable output
     * with overdue slots followed by slots due in this step. Deadlines stay
     * scheduled until the caller reschedules or erases them.
     */
    void collect(Wheel &wheel, time::Milliseconds now_ms, slot::SlotVector &due_slots);

} // namespace serakki::timing::wheel
