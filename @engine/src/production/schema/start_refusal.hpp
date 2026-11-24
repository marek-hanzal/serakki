#pragma once

#include "identity/schema/identity.hpp"
#include "production-input/schema/index.hpp"
#include "production/schema/start_block.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::production {

    /*
     * Rejected admission of one Recipe on a live owner. Order can try a later
     * candidate, while a direct command can report the reason to its caller.
     */
    struct StartRefusal {
        /* Reason selected by start refusal precedence. */
        StartBlock block = StartBlock::held;

        /* Live Item identity that would own the Job. */
        serakki::identity::Identity owner = 0;

        /* Definition UID of the requested Recipe. */
        serakki::uid::Uid recipe = 0;

        /* The owner's paid Job identity when the owner is busy. */
        serakki::identity::Identity blocking_job = 0;

        /* First unsatisfied material input when allocation finds a shortage. */
        serakki::production::input::Index input_index = 0;
    };

} // namespace serakki::production
