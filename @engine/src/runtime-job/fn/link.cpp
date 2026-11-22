#include "runtime-job/schema/jobs.hpp"

#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"

#include <vector>

namespace serakki::runtime::job {

using neon::kNoSlot;
using serakki::slot::Slot;

void Jobs::link_order(Slot job_slot, Slot previous_slot, Slot next_slot) {
    rows[job_slot].prev = previous_slot;
    rows[job_slot].next = next_slot;
    if (previous_slot == kNoSlot)
        head = job_slot;
    else
        rows[previous_slot].next = job_slot;
    if (next_slot == kNoSlot)
        tail = job_slot;
    else
        rows[next_slot].prev = job_slot;
}

void Jobs::unlink_order(Slot job_slot) {
    const Slot previous_slot = rows[job_slot].prev;
    const Slot next_slot = rows[job_slot].next;
    if (previous_slot == kNoSlot)
        head = next_slot;
    else
        rows[previous_slot].next = next_slot;
    if (next_slot == kNoSlot)
        tail = previous_slot;
    else
        rows[next_slot].prev = previous_slot;
    rows[job_slot].prev = kNoSlot;
    rows[job_slot].next = kNoSlot;
}

void Jobs::link_conditional(Slot job_slot) {
    rows[job_slot].cond_prev = conditional_tail;
    rows[job_slot].cond_next = kNoSlot;
    if (conditional_tail == kNoSlot)
        conditional_head = job_slot;
    else
        rows[conditional_tail].cond_next = job_slot;
    conditional_tail = job_slot;
}

void Jobs::unlink_conditional(Slot job_slot) {
    const Slot previous_slot = rows[job_slot].cond_prev;
    const Slot next_slot = rows[job_slot].cond_next;
    if (previous_slot == kNoSlot)
        conditional_head = next_slot;
    else
        rows[previous_slot].cond_next = next_slot;
    if (next_slot == kNoSlot)
        conditional_tail = previous_slot;
    else
        rows[next_slot].cond_prev = previous_slot;
    rows[job_slot].cond_prev = kNoSlot;
    rows[job_slot].cond_next = kNoSlot;
}

}
