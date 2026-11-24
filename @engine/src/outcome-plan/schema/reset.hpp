#pragma once

#include "definition/schema/reference.hpp"
#include "identity/schema/identity.hpp"

namespace serakki::outcome::plan {

    /*
     * Rebuilds a Space with a new active definition. An explicitly named
     * global target is looked up at application time, so an earlier effect
     * can initialize it.
     */
    struct Reset {
        /* Layout and initial content to install on reset. */
        definition::Reference new_def{};

        /* Captured origin Space identity for an implicit target. */
        serakki::identity::Identity target_space_id = 0;

        /* Definition reference when the authored target is a named global Space. */
        definition::Reference target_global_def{};
    };

} // namespace serakki::outcome::plan
