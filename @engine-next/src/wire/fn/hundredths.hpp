#pragma once

#include <cmath>
#include <cstdint>
#include <optional>

namespace serakki::inline next {
    // The bound of an f64 SKB3 writes as hundredths: then a decimal value fits a
    // varint within JavaScript's safe integers.
    inline constexpr double hundredths_limit = 0x1p50;

    // An f64 as a whole number of hundredths, when dividing that number by 100
    // gives the value back exactly; JavaScript divides alike, so both sides read
    // the same double.
    [[nodiscard]] inline std::optional<std::int64_t> hundredths(double value) noexcept {
        const double units = std::round(value * 100.0);
        if (!(std::abs(units) <= hundredths_limit) || units / 100.0 != value)
            return std::nullopt;
        return static_cast<std::int64_t>(units);
    }
} // namespace serakki::inline next
