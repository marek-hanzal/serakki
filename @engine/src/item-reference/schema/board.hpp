#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::item::reference {

    /*
     * Item identity, definition and cell as observed on a Board. Gestures
     * validate this reference against Session. Hints can use it to identify
     * an actor from the previous Board observation.
     */
    struct Board {
        /*
         * Session identity captured in the Board observation.
         */
        serakki::identity::Identity id = 0;

        /*
         * Item definition at that observation, used to match across revisions.
         */
        serakki::uid::Uid def_uid = 0;

        /*
         * Observed Space and cell used to resolve the Item.
         */
        serakki::board::location::Location location{};
    };

} // namespace serakki::item::reference
