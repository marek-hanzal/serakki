#pragma once

#include "clock/schema/clock.hpp"

namespace serakki::outcome::plan {

    /* Sets the world clock to an authored time of day. */
    struct Time {
        /* Clock value installed when execution reaches this effect. */
        serakki::clock::Clock time{};
    };

} // namespace serakki::outcome::plan
