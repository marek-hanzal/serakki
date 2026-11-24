#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"

namespace serakki::drop {

    /*
     * Exact source of a revision-bound Drop. Both revision and cell must
     * match for a Drop that changes the Board.
     */
    struct ExactSource {
        /*
         * Identity of the Item the command moves.
         */
        serakki::identity::Identity id = 0;

        /*
         * Expected live revision when the Drop is classified.
         */
        serakki::identity::Identity revision = 0;

        /*
         * Cell observed before issuing the Drop.
         */
        serakki::board::location::Location location{};
    };

} // namespace serakki::drop
