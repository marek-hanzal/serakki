#pragma once

#include "counter/constant/max_magnitude.hpp"
#include "counter/schema/value.hpp"

#include <cstdint>
#include <optional>

namespace serakki::counter {

    /*
     * Checks a signed amount before storing it in a Counter value, delta or
     * threshold. The reader owns the error reported for an out-of-range amount.
     */
    [[nodiscard]] constexpr std::optional<Value> admit(std::int64_t units) noexcept {
        if (units < -kMaxMagnitude || units > kMaxMagnitude) {
            return {};
        }
        return Value{static_cast<std::int32_t>(units)};
    }

} // namespace serakki::counter
