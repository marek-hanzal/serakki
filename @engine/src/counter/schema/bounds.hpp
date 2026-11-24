#pragma once

#include <cstdint>

namespace serakki::counter {

    /*
     * The effective limits of a live Item's Counter. State carries the limits
     * with the value so transfers, checkpoints and undo restore the same pair.
     */
    struct Bounds {
        /* Lower limit in whole units when kHasMin is set. */
        std::int32_t minimum = 0;

        /* Upper limit in whole units when kHasMax is set. */
        std::int32_t maximum = 0;

        /* Active sides. A live Counter must have at least one. */
        std::uint8_t mask = 0;

        friend constexpr bool operator==(Bounds, Bounds) noexcept = default;
    };

} // namespace serakki::counter
