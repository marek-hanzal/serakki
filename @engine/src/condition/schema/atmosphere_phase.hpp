#pragma once

#include "definition/schema/def_ref.hpp"

namespace serakki::condition {

/* Checks the effective Atmosphere and its phase at the pinned game time. */
struct AtmospherePhase {
    /* Global Space to inspect. A zero UID uses the Condition origin. */
    neon::DefRef named_space{};

    /* Atmosphere that must be effective in that Space. */
    neon::DefRef atmosphere{};

    /* Phase of that Atmosphere, or a zero UID to accept any phase. */
    neon::DefRef phase{};
};

}
