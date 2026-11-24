#pragma once

#include "outcome/schema/destination.hpp"

namespace serakki::outcome {

    /* Selects the current Space when the branch applies. */
    struct Navigation {
        /* Authored address to resolve relative to the pinned context. */
        Destination destination{};
    };

} // namespace serakki::outcome
