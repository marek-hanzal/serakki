#pragma once

#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "outcome-plan/schema/plan.hpp"

namespace serakki::contact {

    /*
     * One side of an Apply/Receive rule, prepared against the contact snapshot.
     * The second side can run only if its original participant still matches
     * after the first side's effects.
     */
    struct Branch {
        /*
         * Outcomes selected before either side changes the Session.
         */
        serakki::outcome::plan::Plan plan;

        /*
         * Exact participant that must still be live at application time.
         */
        serakki::identity::Identity subject_id = 0;

        /*
         * Captured Item definition index, checked again before applying the plan.
         */
        definition::Index subject_def = definition::kNoIndex;

        /*
         * Marks the target's branch so a refusal identifies the affected side.
         */
        bool receiver = false;
    };

} // namespace serakki::contact
