#pragma once

#include <cstdint>

namespace serakki::simulation {

    /*
     * Milliseconds credited to the Job and Interval timelines by one simulation
     * step. Timing-wheel buckets and the advance reply use the same cadence.
     * The Clock has its own per-step increment in game time.
     */
    inline constexpr std::uint32_t kStepMs = 100;

} // namespace serakki::simulation
