#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::item::record {

    /*
     * A successful Apply or Receive contact. It captures the participants and
     * selected rule before Outcomes can remove either Item. Session uses it
     * for publication and the immediate interaction reply.
     */
    struct InteractionRecord {
        /* Space where the initiating Item was when contact began. */
        serakki::identity::Identity space = 0;

        /* Initiating Item and its definition. */
        serakki::identity::Identity source = 0;
        serakki::uid::Uid source_uid = 0;

        /* Target Item and its definition. */
        serakki::identity::Identity target = 0;
        serakki::uid::Uid target_uid = 0;

        /* UID of the applied rule. Receive selects the target's rule, Apply the source's. */
        serakki::uid::Uid rule_uid = 0;
        bool receive = false;

        /*
         * Move contact can carry the target's prior Board location for its
         * animation. A zero Space in target_loc denotes an absent location.
         */
        bool via_move = false;
        serakki::board::location::Location target_loc{};
    };

} // namespace serakki::item::record
