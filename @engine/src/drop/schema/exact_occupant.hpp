#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::drop {

    /*
     * Observed occupant for a revision-bound Drop.
     * The command supplies the cell this occupant must still occupy.
     */
    struct ExactOccupant {
        /*
         * Identity of the expected occupant.
         */
        serakki::identity::Identity id = 0;

        /*
         * Expected live revision of that occupant.
         */
        serakki::identity::Identity revision = 0;
    };

} // namespace serakki::drop
