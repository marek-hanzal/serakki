#pragma once

#include <cmath>
#include <cstdint>
#include <optional>

namespace serakki {
    class Clock {
      public:
        [[nodiscard]] static std::optional<Clock> admit(double minutes) noexcept {
            if (!std::isfinite(minutes) || minutes < 0 || minutes >= 1440)
                return {};
            const double scaled = minutes * 10'000.0;
            const double integral = std::floor(scaled);
            return Clock(
                static_cast<std::uint32_t>(integral + (scaled - integral >= 0.5)) % day_units
            );
        }

        [[nodiscard]] double minutes() const noexcept {
            return units_ / 10'000.0;
        }

        [[nodiscard]] std::uint32_t units() const noexcept {
            return units_;
        }

        [[nodiscard]] Clock next_step() const noexcept {
            return Clock((units_ + 375) % day_units);
        }

        friend bool operator==(Clock, Clock) = default;
        Clock() = default;

      private:
        static constexpr std::uint32_t day_units = 14'400'000;

        explicit Clock(std::uint32_t units) noexcept : units_(units) {
        }

        std::uint32_t units_ = 0;
    };
} // namespace serakki
