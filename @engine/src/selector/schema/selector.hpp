#pragma once

#include "definition/schema/reference.hpp"
#include "selector/schema/kind.hpp"

namespace serakki::selector {

    /*
     * Selects Item definitions by Item UID, Group membership or no definition
     * filter. Session callers apply their own eligibility and location rules.
     */
    struct Selector {
        /* Determines the catalog addressed by target. */
        Kind kind = Kind::any;

        /* Bound Item or Group definition, with the authored UID kept on a miss. */
        definition::Reference target{};
    };

} // namespace serakki::selector
