#pragma once

#include "clock/schema/clock.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::atmosphere {

    /*
     * One named entry on the daily Atmosphere timeline. Conditions use its
     * compiled index to test whether it is the active phase.
     */
    struct Phase {
        /* Authored identity referenced by the Atmosphere Phase rule. */
        serakki::uid::Uid uid = 0;

        /* Authored start on the game clock, measured from midnight. */
        serakki::clock::Clock time{};
    };

} // namespace serakki::atmosphere
