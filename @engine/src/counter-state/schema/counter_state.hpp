#pragma once

#include "counter/schema/bounds.hpp"
#include "counter/schema/value.hpp"

namespace serakki::counter::state {

    /*
     * Value and effective bounds of a Counter on an Item. Compiled initial
     * Counters provide the starting state. Checkpoints, Counter transfers and
     * undo carry the pair so later changes use the limits that were in effect
     * for the recorded value.
     */
    struct CounterState {
        /*
         * Signed whole amount read by Rules and changed by Counter Outcomes.
         * The result of a delta saturates at this instance's effective bounds.
         */
        serakki::counter::Value value{};

        /*
         * Effective lower limit, upper limit or both. Admission checks the value
         * against these limits, and subsequent deltas clamp to them. An admitted
         * Counter has at least one active limit.
         */
        serakki::counter::Bounds bounds{};

        friend constexpr bool operator==(CounterState, CounterState) noexcept = default;
    };

} // namespace serakki::counter::state
