#pragma once

#include <cstdint>

namespace serakki::clock {

    /*
     * Length of the daily cycle in game milliseconds. Also the exclusive upper
     * bound for a time of day.
     */
    inline constexpr std::uint32_t kDayMs = 86'400'000;

} // namespace serakki::clock
