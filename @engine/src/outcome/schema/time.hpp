#pragma once

#include "clock/schema/clock.hpp"
#include "outcome/schema/compiled.hpp"

namespace serakki::outcome {

/* Sets the runtime's time of day when the branch applies. */
struct Time {
    /* New game clock value admitted from the authored milliseconds. */
    Compiled<clock::Clock> time = clock::Clock{};
};

}
