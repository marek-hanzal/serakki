#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <optional>

namespace serakki {
    class CounterNumber {
      public:
        [[nodiscard]] static std::optional<CounterNumber> admit(double value) noexcept {
            if (!std::isfinite(value) || std::abs(value) > 1'000'000)
                return {};
            const double scaled = value * 100.0;
            const double integral = std::floor(scaled);
            return CounterNumber(static_cast<std::int32_t>(integral + (scaled - integral >= 0.5)));
        }

        [[nodiscard]] std::int32_t units() const noexcept {
            return units_;
        }

        [[nodiscard]] double number() const noexcept {
            return units_ / 100.0;
        }

        friend bool operator==(CounterNumber, CounterNumber) = default;
        CounterNumber() = default;

      private:
        explicit CounterNumber(std::int32_t units) noexcept : units_(units) {
        }

        std::int32_t units_ = 0;
        friend struct CounterBounds;
    };

    struct CounterBounds {
        std::int32_t minimum = 0;
        std::int32_t maximum = 0;
        std::uint8_t present = 0;
        static constexpr std::uint8_t has_minimum = 1;
        static constexpr std::uint8_t has_maximum = 2;

        [[nodiscard]] bool admits(CounterNumber value) const noexcept {
            return present > 0 && present <= 3 &&
                   (!(present & has_minimum) ||
                    (minimum >= -100'000'000 && minimum <= 100'000'000)) &&
                   (!(present & has_maximum) ||
                    (maximum >= -100'000'000 && maximum <= 100'000'000)) &&
                   (!(present & has_minimum) || value.units() >= minimum) &&
                   (!(present & has_maximum) || value.units() <= maximum) &&
                   (present != 3 || minimum <= maximum);
        }

        [[nodiscard]] CounterNumber apply(CounterNumber value, CounterNumber delta) const noexcept {
            auto sum = static_cast<std::int64_t>(value.units()) + delta.units();
            sum = std::clamp(sum, std::int64_t{-100'000'000}, std::int64_t{100'000'000});
            if (present & has_minimum)
                sum = std::max(sum, static_cast<std::int64_t>(minimum));
            if (present & has_maximum)
                sum = std::min(sum, static_cast<std::int64_t>(maximum));
            return CounterNumber(
                static_cast<std::int32_t>(
                    std::clamp(sum, std::int64_t{-100'000'000}, std::int64_t{100'000'000})
                )
            );
        }

        friend bool operator==(CounterBounds, CounterBounds) = default;
    };

    struct CounterReceipt {
        CounterNumber value;
        CounterBounds bounds;
        friend bool operator==(const CounterReceipt &, const CounterReceipt &) = default;
    };
} // namespace serakki
