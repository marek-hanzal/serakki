#pragma once

#include "identity/schema/identity.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/timing_wheel.hpp"
#include "kernel/types.hpp"
#include "runtime/schema/live_count.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"

#include <vector>

namespace serakki::runtime::job {

/*
 * Active Job slots and their traversal and scheduling indexes. Run-while
 * Jobs are visited through the conditional list. The wheel schedules
 * Jobs with deadlines and accepts deferred repairs from the undo journal.
 */
struct Jobs {
    std::vector<serakki::job::runtime::JobRuntime> rows;
    serakki::slot::SlotVector free_slots;
    serakki::slot::SlotVector deferred_free;
    serakki::slot::Slot head = neon::kNoSlot;
    serakki::slot::Slot tail = neon::kNoSlot;
    serakki::slot::Slot conditional_head = neon::kNoSlot;
    serakki::slot::Slot conditional_tail = neon::kNoSlot;
    LiveCount count = 0;
    neon::FlatMap<serakki::identity::Identity, serakki::slot::Slot> by_id;
    neon::TimingWheel wheel;
    serakki::slot::SlotVector dirty_slots;
};

}
