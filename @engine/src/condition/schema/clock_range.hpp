#pragma once

#include "clock/schema/clock.hpp"

namespace serakki::condition {

    /* A half-open span of the game day that can cross midnight. */
    struct ClockRange {
        /* Inclusive time of day at the start of the span. */
        clock::Clock from{};

        /* Exclusive end of the span. An earlier time wraps past midnight. */
        clock::Clock until{};
    };

} // namespace serakki::condition
