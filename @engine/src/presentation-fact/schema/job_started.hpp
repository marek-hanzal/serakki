#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::presentation::fact {

    /*
     * Job start cue for the watched owner. It can reach a Detail-only view.
     */
    struct JobStarted {
        /* Item identity whose Detail can react to the start. */
        serakki::identity::Identity owner = 0;

        /* Definition UID of the Recipe the owner started. */
        serakki::uid::Uid recipe = 0;
    };

} // namespace serakki::presentation::fact
