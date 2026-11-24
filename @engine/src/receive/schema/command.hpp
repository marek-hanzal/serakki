#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::receive {

    /*
     * Exact Item pair for internal.applyReceive. Both identities and revisions
     * must still match the live participants when the command settles.
     */
    struct Command {
        /*
         * Session identity of the source Item, which acts as Dragged Self.
         */
        serakki::identity::Identity source = 0;

        /*
         * Expected revision of that source at admission.
         */
        serakki::identity::Identity source_revision = 0;

        /*
         * Session identity of the target Item, which acts as Target Self.
         */
        serakki::identity::Identity target = 0;

        /*
         * Expected revision of that target at admission.
         */
        serakki::identity::Identity target_revision = 0;
    };

} // namespace serakki::receive
