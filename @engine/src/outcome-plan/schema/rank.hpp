#pragma once

#include "location/schema/coordinate.hpp"
#include "outcome-plan/schema/order_candidate.hpp"

namespace serakki::outcome::plan {

    /* Temporary key and candidate used to sort Order targets during selection. */
    struct Rank {
        /* Chebyshev distance from the Outcome origin. */
        serakki::location::Coordinate distance = 0;

        /* Location and identity also break distance ties. */
        OrderCandidate candidate{};
    };

} // namespace serakki::outcome::plan
