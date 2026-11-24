#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"

namespace serakki::drop {

    /*
     * The same Item before and after a relocation or swap.
     * The reply contains both cells so the host can reconcile the relocation.
     */
    struct MovedActor {
        /*
         * Identity preserved by the relocation.
         */
        serakki::identity::Identity id = 0;

        /*
         * Revision issued by the relocation.
         */
        serakki::identity::Identity revision = 0;

        /*
         * Board cell before relocation.
         */
        serakki::board::location::Location previous{};

        /*
         * Board cell after relocation.
         */
        serakki::board::location::Location location{};
    };

} // namespace serakki::drop
