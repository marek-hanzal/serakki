#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::item::relocate {

    /*
     * Captures an accepted exact placement, including the prior cell for
     * consumers that reconcile the Item's old and new Board positions.
     */
    struct Result {
        /* The live identity and authored definition of the relocated Item. */
        serakki::identity::Identity item = 0;
        serakki::uid::Uid def_uid = 0;

        /* The source and committed destination, including their Space identities. */
        serakki::board::location::Location previous{};
        serakki::board::location::Location location{};
    };

} // namespace serakki::item::relocate
