#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::item::record {

    /*
     * Placement of an existing Item in a Board cell. Session checks that the
     * Item still occupies that cell at settlement before publishing the placement.
     * The prior location and origin let presentation reconstruct the motion.
     */
    struct PlaceRecord {
        /* Session identity and definition UID used to recognize the placed Item. */
        serakki::identity::Identity item = 0;
        serakki::uid::Uid item_uid = 0;

        /* Position just before the placement and the cell it occupied afterward. */
        serakki::board::location::Location previous{};
        serakki::board::location::Location location{};

        /* Item identity used to look up the visual origin of placement. */
        serakki::identity::Identity origin = 0;
    };

} // namespace serakki::item::record
