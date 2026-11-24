#pragma once

#include "counter/constant/bound_flags.hpp"
#include "counter/constant/max_magnitude.hpp"
#include "counter/schema/bounds.hpp"
#include "counter/schema/value.hpp"

namespace serakki::counter {

    /*
     * Checks a value and its effective limits together at Config or State
     * admission. A live Counter has a recognized mask and ordered limits.
     */
    [[nodiscard]] constexpr bool contains(const Bounds &bounds, Value value) noexcept {
        constexpr auto both = kHasMin | kHasMax;
        if (bounds.mask == 0 || bounds.mask > both) {
            return false;
        }
        if (value.units < -kMaxMagnitude || value.units > kMaxMagnitude) {
            return false;
        }
        if ((bounds.mask & kHasMin) &&
            (bounds.minimum < -kMaxMagnitude || bounds.minimum > kMaxMagnitude || value.units < bounds.minimum)) {
            return false;
        }
        if ((bounds.mask & kHasMax) &&
            (bounds.maximum < -kMaxMagnitude || bounds.maximum > kMaxMagnitude || value.units > bounds.maximum)) {
            return false;
        }
        return bounds.mask != both || bounds.minimum <= bounds.maximum;
    }

} // namespace serakki::counter
