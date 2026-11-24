#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::item::record {

    /*
     * Exchange of two Items' cells during a Drop. Presentation uses both cells
     * from before the swap to resolve where each Item began the command when
     * preparing placement and contact hints.
     */
    struct SwapRecord {
        /* Session identity and definition UID of the dragged Item. */
        serakki::identity::Identity source = 0;
        serakki::uid::Uid source_uid = 0;

        /* Session identity and definition UID of the previous target occupant. */
        serakki::identity::Identity target = 0;
        serakki::uid::Uid target_uid = 0;

        /* Board locations just before the exchange, in source and target order. */
        serakki::board::location::Location source_loc{};
        serakki::board::location::Location target_loc{};
    };

} // namespace serakki::item::record
