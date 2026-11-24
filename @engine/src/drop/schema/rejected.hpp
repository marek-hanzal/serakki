#pragma once

#include "drop/schema/reason.hpp"
#include "identity/schema/identity.hpp"

namespace serakki::drop {

    /*
     * A refused Drop. The reply identifies the rejected gesture even
     * if its source or target has already disappeared.
     */
    struct Rejected {
        /*
         * Why the Drop could not settle.
         */
        Reason reason = Reason::blocked;

        /*
         * Source identity supplied by the command.
         */
        serakki::identity::Identity id = 0;

        /*
         * Expected occupant identity, or zero for a free-cell request.
         */
        serakki::identity::Identity target = 0;
    };

} // namespace serakki::drop
