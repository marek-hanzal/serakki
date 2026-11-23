#pragma once

#include "definition/schema/def_ref.hpp"

namespace serakki::condition {

/* Tests the active Space definition at the Condition origin. */
struct InSpace {
    /* Definition that the origin Space must currently use. */
    neon::DefRef space{};
};

}
