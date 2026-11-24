#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::space::state {

    /**
     * State of one initialized place where Items occupy cells on a Board. A Space
     * is shared globally or serves as the Inventory of a specific Item.
     *
     * Checkpoint admission and live-world validation use this record to check
     * the Space's address and the Item locations that refer to it. During restore,
     * session::restore creates the Board layout from active_def. Item records store
     * the Space ID and cell coordinates. Importing those records rebuilds Board
     * occupancy.
     */
    struct SpaceState {
        /**
         * Session identity of this place. World uses it in its current and previous
         * Space references and in each resident Item's location.
         */
        identity::Identity id = 0;

        /**
         * Session identity of the Item whose Inventory this is. Zero denotes the
         * shared global instance of the creating definition.
         */
        identity::Identity owner = 0;

        /**
         * UID of the definition named when the Space was created. Together with
         * owner, it forms the lookup address that finds this instance after resets.
         */
        serakki::uid::Uid creating_def = 0;

        /**
         * UID of the definition supplying the current Board layout and usable cells.
         * A reset can choose a different layout for this same instance.
         */
        serakki::uid::Uid active_def = 0;
    };

} // namespace serakki::space::state
