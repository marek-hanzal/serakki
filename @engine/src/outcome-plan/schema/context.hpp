#pragma once

#include "board-location/schema/location.hpp"
#include "condition/schema/context.hpp"
#include "identity/schema/identity.hpp"

namespace serakki::outcome::plan {

    /*
     * Pinned inputs for selecting one Outcome. Contact can share the population
     * snapshot across both sides while resolving each side's own Self.
     */
    struct Context {
        /* Condition reads and the marks used to resolve Self and live targets. */
        serakki::condition::Context condition;

        /* Where an Item effect starts looking for a cell, often the contact target. */
        serakki::board::location::Location placement_anchor{};

        /* Exact counterpart for a destination owned by the interaction target. */
        serakki::identity::Identity interaction_target = 0;
    };

} // namespace serakki::outcome::plan
