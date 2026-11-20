#pragma once

#include <cmath>
#include <cstdint>
#include <optional>

namespace serakki::inline next {
    // Time of day in ten-thousandths of a game minute. A day is 14,400,000 units;
    // one simulation step advances 375 units (64 real minutes per game day).
    struct GameTime {
        static constexpr std::uint32_t day = 14'400'000, step = 375;
        std::uint32_t units = 0;

        // Authored minutes in [0, 1440) round half up; a value rounding to a full day wraps to 0.
        [[nodiscard]] static std::optional<GameTime> admit(double minutes) noexcept {
            if (!std::isfinite(minutes) || minutes < 0 || minutes >= 1440)
                return {};
            const double scaled = minutes * 10'000.0;
            const double whole = std::floor(scaled);
            return GameTime{static_cast<std::uint32_t>(whole + (scaled - whole >= 0.5 ? 1 : 0)) % day};
        }

        [[nodiscard]] double minutes() const noexcept {
            return units / 10'000.0;
        }

        [[nodiscard]] GameTime advanced() const noexcept {
            return {(units + step) % day};
        }

        friend bool operator==(GameTime, GameTime) = default;
    };
} // namespace serakki::inline next
