#pragma once

#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"

namespace serakki::timing::wheel {

    struct Wheel;

    /*
     * Writes one restored deadline before changing the horizon. Existing
     * slots keep their bucket until reset_horizon rebuilds the index.
     */
    void set_deadline_deferred(Wheel &wheel, slot::Slot slot, time::Milliseconds deadline_ms);

    /*
     * Rebuilds the buckets against the restored timeline. Uses the reusable
     * slot list and visits only occupied ring and overflow buckets.
     */
    void reset_horizon(Wheel &wheel, time::Milliseconds now_ms);

} // namespace serakki::timing::wheel
