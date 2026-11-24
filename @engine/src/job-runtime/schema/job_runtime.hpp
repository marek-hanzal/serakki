#pragma once

#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>

namespace serakki::job::runtime {

    /*
     * Live record of one paid run of a Production line on a specific Item.
     * Session keeps it in a reusable slot in Jobs. Simulation uses the work
     * budget and schedule to credit progress, attempt completion and retry
     * blocked Outcomes.
     *
     * Run while gates each step of a conditional Job. An unconditional Job
     * uses a deadline on the shared Job timeline. Checkpoint restore resolves
     * the saved owner and Recipe and rebuilds the slot links and schedule.
     */
    struct JobRuntime {
        /*
         * Identity of the exact paid run. Cancellation looks it up, and
         * completion compares it with the captured handle to guard slot reuse.
         */
        identity::Identity id = 0;

        /*
         * Slot of the Item doing the work, bound at Job start and checkpoint
         * restore. The Item supplies the owner identity. Item removal retires
         * its Job before releasing the slot. Rollback restores the Item before
         * relinking the Job.
         */
        serakki::slot::Slot owner_slot = slot::kNoSlot;

        /*
         * Index of the owner's Recipe in the compiled Config. Simulation can
         * access the Recipe directly. Records, projections and checkpoints
         * get the authored UID from that definition.
         */
        definition::Index recipe_idx = definition::kNoIndex;

        /*
         * Total work assigned at start in milliseconds. Progress and the
         * checkpoint retain the original budget for this run.
         */
        std::uint64_t duration_ms = 0;

        /*
         * Work left in milliseconds, decremented on credited conditional steps.
         * An unconditional Job derives progress from its deadline until it is
         * collected as due. From that point this field stays zero, including
         * while a blocked Outcome waits for retry.
         */
        std::uint64_t remaining_ms = 0;

        /*
         * Absolute time on the Job timeline. The timing wheel uses it for the
         * next completion attempt of an unconditional Job. Conditional Jobs
         * keep it at zero and are credited through the Run while list.
         */
        std::uint64_t deadline_ms = 0;

        /*
         * Whether the Recipe has Run while. That selects conditional list
         * membership and lets Simulation evaluate the gate before crediting.
         */
        bool conditional = false;

        /*
         * Whether the slot currently holds a live run. Retirement clears it
         * immediately, even while the journal still holds the slot for rollback.
         */
        bool alive = false;

        /*
         * Whether a journal pass has queued this Job's deadline for timing-wheel
         * repair. The flag deduplicates the slot until the wheel is reconciled.
         */
        bool wheel_dirty = false;

        /*
         * Previous and next slot in the live Job list. These links preserve
         * iteration and checkpoint order when rollback reinstates a run.
         */
        serakki::slot::Slot prev = slot::kNoSlot;
        serakki::slot::Slot next = slot::kNoSlot;

        /*
         * Previous and next slot among Jobs with Run while. Simulation uses
         * this list to find the work that needs a Condition evaluation.
         */
        serakki::slot::Slot cond_prev = slot::kNoSlot;
        serakki::slot::Slot cond_next = slot::kNoSlot;
    };

} // namespace serakki::job::runtime
