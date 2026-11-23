#pragma once

#include "config/config_types.hpp"
#include "identity/schema/identity.hpp"

namespace serakki::outcome::plan {

/*
 * Rebuilds a Space with a new active definition. An explicitly named
 * global target is looked up at application time, so an earlier effect
 * can initialize it.
 */
struct Reset {
    /* Layout and initial content to install on reset. */
    neon::DefRef new_def{};

    /* Captured origin Space identity for an implicit target. */
    serakki::identity::Identity target_space_id = 0;

    /* Definition reference when the authored target is a named global Space. */
    neon::DefRef target_global_def{};
};

}
