#pragma once

#include "definition/schema/def_ref.hpp"
#include "selector/schema/kind.hpp"

namespace serakki::selector {

/*
 * Selects Item definitions by Item UID, Group membership or no definition
 * filter. Runtime callers apply their own eligibility and location rules.
 */
struct Selector {
    /* Determines the catalog addressed by target. */
    Kind kind = Kind::any;

    /* Bound Item or Group definition, with the authored UID kept on a miss. */
    neon::DefRef target{};
};

}
