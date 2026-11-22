#pragma once

#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"

namespace serakki::runtime::undo {

/*
 * A removed Job's recipe, clock, owner and neighbors. Replay and rollback use
 * them to reattach the active run and restore it to the appropriate schedule.
 */
struct JobSnapshot {
    serakki::slot::Slot slot = neon::kNoSlot;
    serakki::identity::Identity id = 0;
    serakki::slot::Slot owner_slot = neon::kNoSlot;
    neon::DefIdx recipe_idx = neon::kNoDef;
    serakki::time::Milliseconds duration_ms = 0;
    serakki::time::Milliseconds remaining_ms = 0;
    serakki::time::Milliseconds deadline_ms = 0;
    bool conditional = false;
    serakki::slot::Slot prev = neon::kNoSlot;
    serakki::slot::Slot next = neon::kNoSlot;
};

}
