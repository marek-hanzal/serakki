#pragma once

#include <cstdint>

namespace serakki::counter {

    /*
     * Maximum absolute amount for values, deltas and explicit limits. It also
     * caps deltas on the side of a Counter with no explicit limit.
     */
    inline constexpr std::int32_t kMaxMagnitude = 1'000'000;

} // namespace serakki::counter
