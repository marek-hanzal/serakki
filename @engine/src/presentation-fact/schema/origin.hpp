#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"

namespace serakki::presentation::fact {

    /*
     * Captured starting point for a placement animation.
     */
    struct Origin {
        /* Identity to match against an observed or still live actor. */
        serakki::identity::Identity item = 0;

        /* Cell the actor occupied before the command. */
        serakki::board::location::Location location{};
    };

} // namespace serakki::presentation::fact
