#pragma once

#include "flat-map/schema/map.hpp"
#include "identity/schema/identity.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "slot/schema/live_count.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"
#include "timing-wheel/schema/wheel.hpp"

#include <vector>

namespace serakki::job {

    /*
     * Live Production runs and their indexes. A command may retire a run
     * and restore it to the same slot while replaying the undo journal.
     */
    struct Jobs {
        /* Slot-indexed runs, including the rows available for reuse. */
        std::vector<runtime::JobRuntime> rows;

        /* Reusable slots and retired slots held until the outer transaction settles. */
        slot::SlotVector free_slots;
        slot::SlotVector deferred_free;

        /* Traversal endpoints for checkpoint and inspection order. */
        slot::Slot head = slot::kNoSlot;
        slot::Slot tail = slot::kNoSlot;

        /* Run while Jobs form a separate list for sampling gates at the Tick barrier. */
        slot::Slot conditional_head = slot::kNoSlot;
        slot::Slot conditional_tail = slot::kNoSlot;

        /* Occupied slots and the lookup from active Job identity to slot. */
        serakki::slot::LiveCount live_count = 0;
        serakki::flat_map::Map<identity::Identity, slot::Slot> by_id;

        /* Deadline schedule and slots queued for repair during journal traversal. */
        timing::wheel::Wheel wheel;
        slot::SlotVector dirty_slots;
    };

} // namespace serakki::job
