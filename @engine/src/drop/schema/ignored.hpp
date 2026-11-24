#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"

namespace serakki::drop {

    /*
     * A Drop to the source's own cell. Settlement can end the hold
     * even when the placement itself is a no-op.
     */
    struct Ignored {
        /*
         * Source identity supplied by the command.
         */
        serakki::identity::Identity id = 0;

        /*
         * Source cell echoed in the reply.
         */
        serakki::board::location::Location location{};
    };

} // namespace serakki::drop
