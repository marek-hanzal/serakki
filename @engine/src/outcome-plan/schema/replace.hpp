#pragma once

#include "definition/schema/reference.hpp"
#include "identity/schema/identity.hpp"

namespace serakki::outcome::plan {

    /*
     * Replaces the captured Self at its live cell. A later Transfer can read
     * Counter values captured at this replacement.
     */
    struct Replace {
        /* Exact Self being retired. */
        serakki::identity::Identity owner_id = 0;

        /* Definition of the successor created in that cell. */
        definition::Reference next_item{};
    };

} // namespace serakki::outcome::plan
