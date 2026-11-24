#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::item::record {

    /*
     * Candidate disappearance of an Item after removal or replacement. Session
     * uses the final membership of the Item and any successor to decide whether
     * it can publish the disappearance and play its cue.
     */
    struct DisappearRecord {
        /* Identity, definition UID and last Board location of the departing Item. */
        serakki::identity::Identity item = 0;
        serakki::uid::Uid item_uid = 0;
        serakki::board::location::Location location{};

        /* Replacement Item's identity, or zero for removal without replacement. */
        serakki::identity::Identity successor = 0;

        /* Whether this departure is eligible to appear in presentation. */
        bool visible = true;
    };

} // namespace serakki::item::record
