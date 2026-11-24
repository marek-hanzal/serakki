#pragma once

#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::board::observation {

    /*
     * Records the identity, definition and Material the host last observed.
     * Hint selection can use it after that Item has left the current Board.
     */
    struct Actor {
        serakki::identity::Identity id = 0;
        serakki::uid::Uid item_uid = 0;
        serakki::uid::Uid material_uid = 0;
    };

} // namespace serakki::board::observation
