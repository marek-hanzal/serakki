#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::board::location {
    struct Location;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::item::relocate {

    struct Result;

    /*
     * Places an unheld Item at an exact Board cell. Work and Inventory
     * ownership follow the Item, and every accepted relocation issues a
     * revision, including a placement at its existing cell.
     * The caller owns the transaction and publication.
     */
    Result execute(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::identity::Identity item,
        serakki::board::location::Location destination
    );

} // namespace serakki::item::relocate
