#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::session::state {

    /*
     * A saved Atmosphere override cannot be applied to its Space. Its Space,
     * Atmosphere references or transition progress failed validation.
     */
    struct AtmosphereIssue {
        identity::Identity space = 0;
    };

} // namespace serakki::session::state
