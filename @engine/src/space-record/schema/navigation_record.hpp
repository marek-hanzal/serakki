#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::space::record {

    /*
     * A change of the player's current Space during a command. Session reduces
     * intermediate navigation to the transition from the original Space to the
     * final selection. It also carries the old definition if navigation was
     * forced by removal of the original Space.
     */
    struct NavigationRecord {
        /* Session Space identities before and after the transition. */
        serakki::identity::Identity previous = 0;
        serakki::identity::Identity current = 0;

        /* Active definition UID of the removed Space, or zero for ordinary navigation. */
        serakki::uid::Uid destroyed_def = 0;
    };

} // namespace serakki::space::record
