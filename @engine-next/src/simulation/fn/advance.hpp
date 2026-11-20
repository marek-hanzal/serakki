#pragma once

#include "apply/schema/applied.hpp"

#include <cstdint>
#include <expected>

namespace serakki::inline next {
    // Simulates whole steps of 100 ms (375 clock units each). One step: the
    // clock and timeline advance; conditional Jobs that existed before the step
    // check runWhile once, then runnable and due Jobs are credited and completed
    // by identity; timer owners due before the step take their turns by
    // identity, firing intervals in authored order; transitions of older Spaces
    // progress; the previous Space settles. Entities born in a step act from the
    // next one. A refused completion or pulse rolls back alone; any fault fails
    // the whole advance. Returns the simulated milliseconds.
    [[nodiscard]] std::expected<std::uint64_t, Failure> advance(ApplyContext &context, std::uint64_t steps);
} // namespace serakki::inline next
