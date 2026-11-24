#pragma once

#include "clock/constant/day_ms.hpp"
#include "clock/constant/game_ms_per_step.hpp"
#include "clock/schema/clock.hpp"

namespace serakki::clock {

    /*
     * Credits one fixed simulation step to an admitted clock. Crossing midnight
     * keeps the portion of that step earned in the next day.
     */
    [[nodiscard]] constexpr Clock step(Clock clock) noexcept {
        const auto next = clock.milliseconds + kGameMsPerStep;
        return Clock{next < kDayMs ? next : next - kDayMs};
    }

} // namespace serakki::clock
