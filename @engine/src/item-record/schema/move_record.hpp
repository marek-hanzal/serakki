#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::item::record {

    /*
     * A successful step of an authored Move. The route can move to a free cell
     * or execute an interaction at an occupied cell. The record lets
     * presentation identify the step separately from any settled placement.
     */
    struct MoveRecord {
        /* Session identity and definition UID of the Item executing Move. */
        serakki::identity::Identity item = 0;
        serakki::uid::Uid item_uid = 0;

        /* Origin of the step and the routed cell, including a contact cell. */
        serakki::board::location::Location previous{};
        serakki::board::location::Location location{};
    };

} // namespace serakki::item::record
