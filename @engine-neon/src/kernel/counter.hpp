#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <optional>

namespace neon {

// Canonical Counter value in hundredths: [-100,000,000 .. +100,000,000] (i.e. [-1e6 .. +1e6]).
struct CounterVal {
    static constexpr std::int32_t kMaxAbs = 100'000'000;

    std::int32_t units = 0;

    [[nodiscard]] static std::optional<CounterVal> admit(double v) noexcept {
        if (!std::isfinite(v) || std::abs(v) > 1'000'000.0) return {};
        const double scaled = v * 100.0;
        const double fl = std::floor(scaled);
        const auto rounded = static_cast<std::int32_t>(fl + (scaled - fl >= 0.5 ? 1.0 : 0.0));
        return CounterVal{rounded};
    }

    [[nodiscard]] double number() const noexcept { return static_cast<double>(units) / 100.0; }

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

    [[nodiscard]] CounterVal apply(CounterVal v, CounterVal delta) const noexcept {
        std::int64_t sum = static_cast<std::int64_t>(v.units) + delta.units;
        sum = std::clamp<std::int64_t>(sum, -CounterVal::kMaxAbs, CounterVal::kMaxAbs);
        if (mask & kHasMin) sum = std::max<std::int64_t>(sum, min_u);
        if (mask & kHasMax) sum = std::min<std::int64_t>(sum, max_u);
        sum = std::clamp<std::int64_t>(sum, -CounterVal::kMaxAbs, CounterVal::kMaxAbs);
        return CounterVal{static_cast<std::int32_t>(sum)};
    }

    friend constexpr bool operator==(CounterBounds, CounterBounds) noexcept = default;
};

struct CounterState {
    CounterVal value{};
    CounterBounds bounds{};
    friend constexpr bool operator==(CounterState, CounterState) noexcept = default;
};

} // namespace neon
