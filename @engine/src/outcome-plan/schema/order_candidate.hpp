#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"

namespace serakki::outcome::plan {

/*
 * One possible Order target read from the pinned population. The executor
 * rechecks the live Item, then evaluates Recipe gates at the captured origin.
 */
struct OrderCandidate {
    /* Exact Item to try, even when later effects have moved it. */
    serakki::identity::Identity id = 0;

    /* Definition index checked against the live candidate before starting. */
    neon::DefIdx definition_index = neon::kNoDef;

    /* Pinned origin used by the candidate's Recipe Conditions. */
    serakki::board::location::Location location{};
};

}
