#pragma once

#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::production::input {

    /*
     * One Item selected for payment. Production consumes the complete cohort
     * in selection order, checking the identity at the saved slot.
     */
    struct Claim {
        /*
         * Slot to retire when Production pays for Job start.
         */
        serakki::slot::Slot item_slot = slot::kNoSlot;

        /*
         * Exact identity that must still occupy that slot.
         */
        serakki::identity::Identity item_id = 0;
    };

} // namespace serakki::production::input
