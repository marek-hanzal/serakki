#pragma once

#include "counter/constant/bound_flags.hpp"
#include "counter/constant/max_magnitude.hpp"
#include "counter/schema/bounds.hpp"
#include "counter/schema/value.hpp"

#include <algorithm>
#include <cstdint>

namespace serakki::counter {

    /*
     * Computes the next Counter value from a delta and numeric limits. Applying
     * the lower limit before the upper limit defines the result even when a
     * provisional state has inverted limits.
     */
    [[nodiscard]] constexpr Value adjust(const Bounds &bounds, Value value, Value delta) noexcept {
        const std::int64_t sum = static_cast<std::int64_t>(value.units) + delta.units;
        const auto lower = (bounds.mask & kHasMin) ? bounds.minimum : -kMaxMagnitude;
        const auto upper = (bounds.mask & kHasMax) ? bounds.maximum : kMaxMagnitude;
        return Value{static_cast<std::int32_t>(std::min<std::int64_t>(upper, std::max<std::int64_t>(lower, sum)))};
    }

} // namespace serakki::counter
