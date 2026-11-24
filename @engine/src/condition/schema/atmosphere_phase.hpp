#pragma once

#include "definition/schema/reference.hpp"

namespace serakki::condition {

    /* Checks the effective Atmosphere and its phase at the pinned game time. */
    struct AtmospherePhase {
        /* Global Space to inspect. A zero UID uses the Condition origin. */
        definition::Reference named_space{};

        /* Atmosphere that must be effective in that Space. */
        definition::Reference atmosphere{};

        /* Phase of that Atmosphere, or a zero UID to accept any phase. */
        definition::Reference phase{};
    };

} // namespace serakki::condition
