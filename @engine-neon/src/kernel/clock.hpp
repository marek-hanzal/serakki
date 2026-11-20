#pragma once

#include <cmath>
#include <cstdint>
#include <optional>

namespace neon {

// Canonical 24-hour world clock in 1/10,000th game-minute fixed-point units [0, 14,400,000).
// One 100ms simulation step advances exactly 0.0375 game minutes = 375 units.
struct Clock {
    static constexpr std::uint32_t kDayUnits = 14'400'000;
    static constexpr std::uint32_t kStepUnits = 375;

    std::uint32_t units = 0;

    [[nodiscard]] static std::optional<Clock> admit(double minutes) noexcept {
        if (!std::isfinite(minutes) || minutes < 0.0 || minutes >= 1440.0) return {};
        const double scaled = minutes * 10'000.0;
        const double fl = std::floor(scaled);
        const auto rounded = static_cast<std::uint32_t>(fl + (scaled - fl >= 0.5 ? 1.0 : 0.0));
        return Clock{rounded % kDayUnits};
    }

    [[nodiscard]] double minutes() const noexcept { return static_cast<double>(units) / 10'000.0; }

    [[nodiscard]] Clock next_step() const noexcept { return Clock{(units + kStepUnits) % kDayUnits}; }

    friend constexpr bool operator==(Clock, Clock) noexcept = default;
};

} // namespace neon
