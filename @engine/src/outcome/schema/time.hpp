#pragma once

#include "clock/schema/clock.hpp"

namespace serakki::outcome {

    /* Sets the runtime's time of day when the branch applies. */
    struct Time {
        /* New game clock value admitted from the authored milliseconds. */
        clock::Clock time{};
    };

} // namespace serakki::outcome
