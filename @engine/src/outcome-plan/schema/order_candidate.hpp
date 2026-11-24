#pragma once

#include "board-location/schema/location.hpp"
#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"

namespace serakki::outcome::plan {

    /*
     * One possible Order target read from the pinned population. The executor
     * rechecks the live Item, then evaluates Recipe gates at the captured origin.
     */
    struct OrderCandidate {
        /* Exact Item to try, even when later effects have moved it. */
        serakki::identity::Identity id = 0;

        /* Definition index checked against the live candidate before starting. */
        definition::Index definition_index = definition::kNoIndex;

        /* Pinned origin used by the candidate's Recipe Conditions. */
        serakki::board::location::Location location{};
    };

} // namespace serakki::outcome::plan
