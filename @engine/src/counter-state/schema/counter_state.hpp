#pragma once

#include "kernel/counter.hpp"

namespace serakki::counter::state {

/**
 * Value and effective bounds of a Counter on an Item. Compiled initial
 * Counters provide the starting state. Checkpoints, Counter transfers and
 * undo carry the pair so later changes use the limits that were in effect
 * for the recorded value.
 */
struct CounterState {
    /**
     * Counter value stored in fixed-point hundredths. Rules can inspect it,
     * and Counter Outcomes change it by applying a delta within the bounds.
     */
    neon::CounterVal value{};

    /**
     * Effective lower limit, upper limit or both. Admission checks the value
     * against these limits, and subsequent deltas clamp to them. An admitted
     * Counter has at least one active limit.
     */
    neon::CounterBounds bounds{};

    friend constexpr bool operator==(CounterState, CounterState) noexcept = default;
};

}
