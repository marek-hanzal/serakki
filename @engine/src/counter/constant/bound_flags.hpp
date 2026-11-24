#pragma once

#include <cstdint>

namespace serakki::counter {

    /* The lower limit is present in Bounds and in a positional Counter state. */
    inline constexpr std::uint8_t kHasMin = 1;

    /* The upper limit is present in Bounds and in a positional Counter state. */
    inline constexpr std::uint8_t kHasMax = 2;

} // namespace serakki::counter
