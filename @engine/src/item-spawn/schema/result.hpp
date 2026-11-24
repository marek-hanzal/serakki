#pragma once

#include "slot/schema/slot.hpp"

namespace serakki::item::spawn {

    /*
     * Identifies the newly spawned Item while it is live. The command reply
     * reads its complete state from this slot before the next command.
     */
    struct Result {
        serakki::slot::Slot item_slot;
    };

} // namespace serakki::item::spawn
