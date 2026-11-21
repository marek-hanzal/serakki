#pragma once

#include <cmath>
#include <cstdint>
#include <optional>

namespace neon {

/**
 * One world's time of day in whole game milliseconds since midnight.
 * Each accepted 100 ms simulation step advances the clock by 2,250 game
 * milliseconds. Explicit clock assignments only change the time of day.
 */
struct Clock {
    static constexpr std::uint32_t kDayMs = 86'400'000;
    static constexpr std::uint32_t kGameMsPerStep = 2'250;

    std::uint32_t milliseconds = 0;

    [[nodiscard]] static std::optional<Clock> admit(double milliseconds) noexcept {
        if (!(milliseconds >= 0 && milliseconds < kDayMs) || std::trunc(milliseconds) != milliseconds)
            return {};
        return Clock{static_cast<std::uint32_t>(milliseconds)};
    }

    [[nodiscard]] static constexpr std::optional<Clock> admit_integer(std::uint64_t milliseconds) noexcept {
        if (milliseconds >= kDayMs) return {};
        return Clock{static_cast<std::uint32_t>(milliseconds)};
    }

    [[nodiscard]] Clock next_step() const noexcept {
        const auto next = milliseconds + kGameMsPerStep;
        return Clock{next < kDayMs ? next : next - kDayMs};
    }

    friend constexpr bool operator==(Clock, Clock) noexcept = default;
};

} // namespace neon
