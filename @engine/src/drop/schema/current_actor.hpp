#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::drop {

    /*
     * An original contact participant that survived. The reply can
     * update that exact Item's identity, revision and cell after settlement.
     */
    struct CurrentActor {
        /*
         * The surviving participant's identity.
         */
        serakki::identity::Identity id = 0;

        /*
         * Live Item definition after the contact.
         */
        serakki::uid::Uid def_uid = 0;

        /*
         * Live revision after all contact effects.
         */
        serakki::identity::Identity revision = 0;

        /*
         * Live Board cell after all contact effects.
         */
        serakki::board::location::Location location{};
    };

} // namespace serakki::drop
