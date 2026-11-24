#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::outcome {

    /*
     * An Item's active interaction prevents the effect from changing it.
     * The Item identity identifies the participant that blocked the Outcome.
     */
    struct HeldRefusal {
        identity::Identity item = 0;
    };

} // namespace serakki::outcome
