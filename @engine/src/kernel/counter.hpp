#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <optional>

namespace neon {

/**
 * Whole signed amount shared by Counter state, Outcome deltas and Rule thresholds.
 * The numeric limit caps saturation even when the Item has only one authored bound.
 */
struct CounterVal {
    static constexpr std::int32_t kMaxAbs = 1'000'000;

    std::int32_t units = 0;

    [[nodiscard]] static std::optional<CounterVal> admit(double value) noexcept {
        if (!(value >= -kMaxAbs && value <= kMaxAbs) || std::trunc(value) != value) return {};
        return CounterVal{static_cast<std::int32_t>(value)};
    }

    [[nodiscard]] static constexpr std::optional<CounterVal> admit_integer(std::int64_t value) noexcept {
        if (value < -kMaxAbs || value > kMaxAbs) return {};
        return CounterVal{static_cast<std::int32_t>(value)};
    }

    friend constexpr bool operator==(CounterVal, CounterVal) noexcept = default;
};

struct CounterBounds {
    static constexpr std::uint8_t kHasMin = 1;
    static constexpr std::uint8_t kHasMax = 2;

    std::int32_t min_u = 0;
    std::int32_t max_u = 0;
    std::uint8_t mask = 0;

    [[nodiscard]] bool admits(CounterVal v) const noexcept {
        if (mask == 0 || mask > 3) return false;
        if (v.units < -CounterVal::kMaxAbs || v.units > CounterVal::kMaxAbs) return false;
        if ((mask & kHasMin) && (min_u < -CounterVal::kMaxAbs || min_u > CounterVal::kMaxAbs || v.units < min_u))
            return false;
        if ((mask & kHasMax) && (max_u < -CounterVal::kMaxAbs || max_u > CounterVal::kMaxAbs || v.units > max_u))
            return false;
        if (mask == 3 && min_u > max_u) return false;
        return true;
    }

    /**
     * Each supplied limit has passed the numeric guard. Apply the lower and
     * then upper limit even in a provisional State with inverted bounds.
     */
    [[nodiscard]] CounterVal apply(CounterVal value, CounterVal delta) const noexcept {
        const std::int64_t sum = static_cast<std::int64_t>(value.units) + delta.units;
        const auto lower = (mask & kHasMin) ? min_u : -CounterVal::kMaxAbs;
        const auto upper = (mask & kHasMax) ? max_u : CounterVal::kMaxAbs;
        return CounterVal{static_cast<std::int32_t>(
            std::min<std::int64_t>(upper, std::max<std::int64_t>(lower, sum))
        )};
    }

    friend constexpr bool operator==(CounterBounds, CounterBounds) noexcept = default;
};

} // namespace neon
