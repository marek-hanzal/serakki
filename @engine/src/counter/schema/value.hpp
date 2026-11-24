#pragma once

#include <cstdint>

namespace serakki::counter {

    /*
     * The same signed amount used for a live Counter, an Outcome delta and a
     * Condition threshold.
     */
    struct Value {
        /* Whole units on the Counter's authored scale. */
        std::int32_t units = 0;

        friend constexpr bool operator==(Value, Value) noexcept = default;
    };

} // namespace serakki::counter
