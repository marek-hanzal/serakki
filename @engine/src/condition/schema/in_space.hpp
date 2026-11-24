#pragma once

#include "definition/schema/reference.hpp"

namespace serakki::condition {

    /* Tests the active Space definition at the Condition origin. */
    struct InSpace {
        /* Definition that the origin Space must currently use. */
        definition::Reference space{};
    };

} // namespace serakki::condition
