#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::session::state {

    /*
     * An Item in the snapshot refers to an unknown Counter, or carries a
     * value or bounds outside the Counter contract.
     */
    struct CounterIssue {
        /* Live Item whose saved Counter failed validation. */
        identity::Identity item = 0;

        /* Authored UID carried by the saved Counter. */
        uid::Uid counter = 0;

        /* A known Counter has invalid data. An unknown Counter has no definition. */
        bool known = false;
    };

} // namespace serakki::session::state
