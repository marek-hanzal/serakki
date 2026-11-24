#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::outcome::plan {

    /* Retires the captured Self and the Inventories owned by it. */
    struct Remove {
        /* Exact Self that must still exist when the executor reaches this effect. */
        serakki::identity::Identity owner_id = 0;
    };

} // namespace serakki::outcome::plan
