#pragma once

#include "outcome-plan/schema/destination.hpp"

namespace serakki::outcome::plan {

    /* Selects a destination for the current Space when applied. */
    struct Navigation {
        /* Address resolved during selection, with live initialization done on use. */
        Destination dest{};
    };

} // namespace serakki::outcome::plan
