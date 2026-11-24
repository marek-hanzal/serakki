#pragma once

#include "slot/schema/slot.hpp"

namespace serakki::job {

    struct Jobs;

    /*
     * Links a slot between its neighbors in checkpoint order. Use kNoSlot
     * at either boundary. Restore and undo can use the same operation.
     */
    void link(Jobs &jobs, slot::Slot job_slot, slot::Slot previous_slot, slot::Slot next_slot);

    /* Detaches a run from checkpoint order before retirement or rewind. */
    void unlink(Jobs &jobs, slot::Slot job_slot);

    /* Appends a Run while Job to the list the Tick visits at the step barrier. */
    void link_conditional(Jobs &jobs, slot::Slot job_slot);

    /* Detaches a Run while Job when it leaves the active set. */
    void unlink_conditional(Jobs &jobs, slot::Slot job_slot);

} // namespace serakki::job
