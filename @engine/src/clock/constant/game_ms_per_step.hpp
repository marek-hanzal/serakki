#pragma once

#include <cstdint>

namespace serakki::clock {

    /*
     * Whole game milliseconds credited to the clock and Atmosphere transitions
     * by each fixed simulation step.
     */
    inline constexpr std::uint32_t kGameMsPerStep = 2'250;

} // namespace serakki::clock
