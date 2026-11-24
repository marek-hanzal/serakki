#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

#include <optional>

namespace serakki::session::state {

    /*
     * A saved Job has no live owner or its owner's definition lacks the
     * referenced Recipe. Either failure prevents reinstating the Job.
     */
    struct JobReferenceIssue {
        /* Job with an unresolved reference. */
        identity::Identity job = 0;

        /* Item that must own the Job after restore. */
        identity::Identity owner = 0;

        /* Missing Recipe UID when the owner exists. Empty when the owner is absent. */
        std::optional<uid::Uid> recipe;
    };

} // namespace serakki::session::state
