#pragma once

#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"

namespace serakki::undo {

    /*
     * A removed Job's recipe, clock, owner and neighbors. Replay and rollback use
     * them to reattach the active run and restore it to the appropriate schedule.
     */
    struct JobSnapshot {
        serakki::slot::Slot slot = slot::kNoSlot;
        serakki::identity::Identity id = 0;
        serakki::slot::Slot owner_slot = slot::kNoSlot;
        definition::Index recipe_idx = definition::kNoIndex;
        serakki::time::Milliseconds duration_ms = 0;
        serakki::time::Milliseconds remaining_ms = 0;
        serakki::time::Milliseconds deadline_ms = 0;
        bool conditional = false;
        serakki::slot::Slot prev = slot::kNoSlot;
        serakki::slot::Slot next = slot::kNoSlot;
    };

} // namespace serakki::undo
