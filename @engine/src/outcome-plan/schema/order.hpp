#pragma once

#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"

#include <cstdint>

namespace serakki::outcome::plan {

    /*
     * Starts an authored Recipe on Self or the first captured candidate that
     * can start it. A Plan stores the ordered candidates in separate ranges.
     */
    struct Order {
        /* Anchors this Order to the exact captured Self when set. */
        bool is_self = false;

        /* Self identity used for the direct start path. */
        serakki::identity::Identity self_id = 0;

        /* Index of the Recipe bound during Construct. */
        definition::Index recipe_idx = definition::kNoIndex;

        /* Start of this Order's slice in Plan.order_candidates. */
        std::uint32_t candidate_begin = 0;

        /* Number of captured candidates belonging to this Order. */
        std::uint32_t candidate_count = 0;
    };

} // namespace serakki::outcome::plan
