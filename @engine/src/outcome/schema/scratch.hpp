#pragma once

#include "outcome-plan/schema/order_candidate.hpp"
#include "outcome-plan/schema/plan.hpp"
#include "routing/schema/scratch.hpp"

namespace serakki::condition {
    struct Scratch;
}

namespace serakki::outcome::plan {
    struct Scratch;
}

namespace serakki::placement {
    struct Scratch;
}

namespace serakki::outcome {

    /*
     * Reusable buffers for Outcomes in one Session. The caller supplies the
     * same Condition, selection and placement buffers to nested Contact
     * application for the duration of a command.
     */
    struct Scratch {
        /* Condition reads shared with Production admission and projection. */
        serakki::condition::Scratch &condition;

        /* Eligible branches are borrowed only until selection produces a Plan. */
        serakki::outcome::plan::Scratch &selection;

        /* Cell search workspace shared with direct Item placement. */
        serakki::placement::Scratch &placement;

        /* Route search owns no data that a Move needs after entering Contact. */
        serakki::routing::Scratch routing{};

        /* Reused by Interval attempts. Contact and Job completion own their plans. */
        serakki::outcome::plan::Plan attempt_plan{};
    };

} // namespace serakki::outcome
