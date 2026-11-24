#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::drop {

    /*
     * Observed occupant for a Board gesture.
     * The target cell belongs to the gesture, so this reference only binds the Item.
     */
    struct SemanticOccupant {
        /*
         * Identity required to still occupy the selected cell.
         */
        serakki::identity::Identity id = 0;

        /*
         * Expected authored Item definition, across revisions.
         */
        serakki::uid::Uid def_uid = 0;
    };

} // namespace serakki::drop
