#pragma once

#include "board-location/schema/location.hpp"
#include "definition/schema/reference.hpp"
#include "identity/schema/identity.hpp"
#include "outcome-plan/schema/effect.hpp"
#include "outcome-plan/schema/order_candidate.hpp"
#include "undo/schema/mark.hpp"

#include <vector>

namespace serakki::outcome::plan {

    /*
     * Resolved effects for one Outcome before it writes to Session. Executors
     * consume the effects in authored order. The caller can reuse both buffers
     * for its next selection after application finishes.
     */
    struct Plan {
        /* Pinned population for Move contacts and Order gates. */
        serakki::undo::Mark population_mark = 0;

        /* Mark where the captured Self was read. */
        serakki::undo::Mark self_mark = 0;

        /* Mark holding the admitted origin and context of the Outcome. */
        serakki::undo::Mark context_mark = 0;

        /* Captured operation origin. Losing this Space ends further application. */
        serakki::board::location::Location origin{};

        /* Exact captured Self, when the Outcome has one. */
        serakki::identity::Identity origin_item = 0;

        /* Definition used to recheck Self before a live write. */
        definition::Reference owner_def{};

        /* Resolved operation values in their application order. */
        std::vector<Effect> effects;

        /* Contiguous ranges of candidates referenced by the selected Orders. */
        std::vector<OrderCandidate> order_candidates;
    };

} // namespace serakki::outcome::plan
