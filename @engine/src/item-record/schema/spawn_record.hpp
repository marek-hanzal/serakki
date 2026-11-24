#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::item::record {

    /*
     * Creation and placement of a new Item. Session checks the recorded
     * identity, definition and cell against settled World before publishing
     * the spawn. The origin can anchor a placement animation.
     */
    struct SpawnRecord {
        /* Session identity assigned to the new Item and its definition UID. */
        serakki::identity::Identity item = 0;
        serakki::uid::Uid item_uid = 0;

        /* Item that originated the spawn, or zero when there is no origin. */
        serakki::identity::Identity origin = 0;

        /* Board cell occupied by the new Item when it was created. */
        serakki::board::location::Location location{};
    };

} // namespace serakki::item::record
