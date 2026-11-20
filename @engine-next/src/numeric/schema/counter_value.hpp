#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <optional>

namespace serakki::inline next {
    // A Counter value in hundredths. Authored reals within ±1e6 round half up to
    // the nearest hundredth; every stored value stays within ±1e8 units.
    struct CounterValue {
        static constexpr std::int32_t limit = 100'000'000;
        std::int32_t units = 0;

        [[nodiscard]] static std::optional<CounterValue> admit(double value) noexcept {
            if (!std::isfinite(value) || std::abs(value) > 1'000'000)
                return {};
            const double scaled = value * 100.0;
            const double whole = std::floor(scaled);
            return CounterValue{static_cast<std::int32_t>(whole + (scaled - whole >= 0.5 ? 1 : 0))};
        }

        [[nodiscard]] double number() const noexcept {
            return units / 100.0;
        }

        friend bool operator==(CounterValue, CounterValue) = default;
    };

    // Optional inclusive bounds; a Counter always has at least one.
    struct CounterBounds {
        std::int32_t minimum = 0, maximum = 0;
        bool has_minimum = false, has_maximum = false;

        [[nodiscard]] bool admits(CounterValue value) const noexcept {
            const auto within = [](std::int32_t bound) {
                return bound >= -CounterValue::limit && bound <= CounterValue::limit;
            };
            return (has_minimum || has_maximum) && (!has_minimum || within(minimum)) &&
                   (!has_maximum || within(maximum)) && (!has_minimum || value.units >= minimum) &&
                   (!has_maximum || value.units <= maximum) &&
                   (!has_minimum || !has_maximum || minimum <= maximum);
        }

        // Adds `delta`, clipping to the global range, then to the bounds, then to the global range.
        [[nodiscard]] CounterValue apply(CounterValue value, CounterValue delta) const noexcept {
            auto sum = std::clamp<std::int64_t>(std::int64_t{value.units} + delta.units, -CounterValue::limit,
                                                CounterValue::limit);
            if (has_minimum)
                sum = std::max<std::int64_t>(sum, minimum);
            if (has_maximum)
                sum = std::min<std::int64_t>(sum, maximum);
            return {static_cast<std::int32_t>(std::clamp<std::int64_t>(sum, -CounterValue::limit, CounterValue::limit))};
        }

        friend bool operator==(CounterBounds, CounterBounds) = default;
    };
} // namespace serakki::inline next
