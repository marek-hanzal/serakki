#pragma once

#include "drop/schema/kind.hpp"
#include "drop/schema/reason.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::contact {
    struct Rule;
}

namespace serakki::drop {

    /*
     * Read-only Drop decision on the current Board. The slots and rule
     * belong to that observation and are consumed immediately by execution.
     */
    struct Plan {
        /*
         * Decision shared by the preview and executor.
         */
        Kind kind = Kind::reject;

        /*
         * Reason reported when the decision is a rejection.
         */
        Reason reason = Reason::blocked;

        /*
         * Resolved source when the action needs a live Item.
         */
        serakki::slot::Slot source_slot = slot::kNoSlot;

        /*
         * Resolved occupant for a swap or contact.
         */
        serakki::slot::Slot target_slot = slot::kNoSlot;

        /*
         * Matched rule borrowed from the Session's Config for a contact.
         */
        const serakki::contact::Rule *contact = nullptr;
    };

} // namespace serakki::drop
