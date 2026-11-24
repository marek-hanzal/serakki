#include "job/fn/link.hpp"

#include "job-runtime/schema/job_runtime.hpp"
#include "job/schema/jobs.hpp"
#include "slot/schema/slot.hpp"

#include <vector>

namespace serakki::job {

    using serakki::slot::kNoSlot;
    using slot::Slot;

    void link(Jobs &jobs, Slot job_slot, Slot previous_slot, Slot next_slot) {
        jobs.rows[job_slot].prev = previous_slot;
        jobs.rows[job_slot].next = next_slot;
        if (previous_slot == kNoSlot) {
            jobs.head = job_slot;
        } else {
            jobs.rows[previous_slot].next = job_slot;
        }
        if (next_slot == kNoSlot) {
            jobs.tail = job_slot;
        } else {
            jobs.rows[next_slot].prev = job_slot;
        }
    }

    void unlink(Jobs &jobs, Slot job_slot) {
        const Slot previous_slot = jobs.rows[job_slot].prev;
        const Slot next_slot = jobs.rows[job_slot].next;
        if (previous_slot == kNoSlot) {
            jobs.head = next_slot;
        } else {
            jobs.rows[previous_slot].next = next_slot;
        }
        if (next_slot == kNoSlot) {
            jobs.tail = previous_slot;
        } else {
            jobs.rows[next_slot].prev = previous_slot;
        }
        jobs.rows[job_slot].prev = kNoSlot;
        jobs.rows[job_slot].next = kNoSlot;
    }

    void link_conditional(Jobs &jobs, Slot job_slot) {
        jobs.rows[job_slot].cond_prev = jobs.conditional_tail;
        jobs.rows[job_slot].cond_next = kNoSlot;
        if (jobs.conditional_tail == kNoSlot) {
            jobs.conditional_head = job_slot;
        } else {
            jobs.rows[jobs.conditional_tail].cond_next = job_slot;
        }
        jobs.conditional_tail = job_slot;
    }

    void unlink_conditional(Jobs &jobs, Slot job_slot) {
        const Slot previous_slot = jobs.rows[job_slot].cond_prev;
        const Slot next_slot = jobs.rows[job_slot].cond_next;
        if (previous_slot == kNoSlot) {
            jobs.conditional_head = next_slot;
        } else {
            jobs.rows[previous_slot].cond_next = next_slot;
        }
        if (next_slot == kNoSlot) {
            jobs.conditional_tail = previous_slot;
        } else {
            jobs.rows[next_slot].cond_prev = previous_slot;
        }
        jobs.rows[job_slot].cond_prev = kNoSlot;
        jobs.rows[job_slot].cond_next = kNoSlot;
    }

} // namespace serakki::job
