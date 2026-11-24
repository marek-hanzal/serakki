#pragma once

#include "condition/schema/result.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::contact {

    /*
     * Explains why a matched Apply or Receive branch could not execute. The
     * Outcome carries this witness until a command needs to report the rejection.
     */
    struct Refusal {
        /* Authored rule that selected the two branches. */
        uid::Uid rule_uid = 0;

        /* Identifies the receiving participant's branch when true. */
        bool receiver = false;

        /* Participant that changed before execution. Zero selects a blocked Condition. */
        identity::Identity changed_item = 0;

        /* Witness for the blocked Condition when the participant survived unchanged. */
        condition::Result condition{};
    };

} // namespace serakki::contact
