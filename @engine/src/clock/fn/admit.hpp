#pragma once

#include "clock/constant/day_ms.hpp"
#include "clock/schema/clock.hpp"

#include <cstdint>
#include <optional>

namespace serakki::clock {

    /*
     * Validates a whole time of day before it enters Session. Config, checkpoint
     * and command readers can attach their own failure to a missing result.
     */
    [[nodiscard]] constexpr std::optional<Clock> admit(std::int64_t milliseconds) noexcept {
        if (milliseconds < 0 || milliseconds >= kDayMs) {
            return {};
        }
        return Clock{static_cast<std::uint32_t>(milliseconds)};
    }

} // namespace serakki::clock
