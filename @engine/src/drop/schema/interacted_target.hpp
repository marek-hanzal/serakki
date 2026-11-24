#pragma once

#include "drop/schema/current_actor.hpp"
#include "drop/schema/interacted_actor.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::drop {

    /*
     * The target of a settled Drop contact.
     * Retains its original definition for the reply even if it was removed.
     */
    struct InteractedTarget {
        /*
         * Reference pair for the original target identity.
         */
        InteractedActor actor{};

        /*
         * Definition used to match the target before contact.
         */
        serakki::uid::Uid def_uid = 0;
    };

} // namespace serakki::drop
