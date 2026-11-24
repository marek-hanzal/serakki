#pragma once

#include <cstdint>

namespace serakki::clock {

    /*
     * The world's shared time of day. Conditions and daily Atmosphere phases
     * read this value from the same Session or its pinned snapshot.
     */
    struct Clock {
        /* Whole game milliseconds since midnight, with zero at midnight. */
        std::uint32_t milliseconds = 0;

        friend constexpr bool operator==(Clock, Clock) noexcept = default;
    };

} // namespace serakki::clock
