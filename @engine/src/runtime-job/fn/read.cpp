#include "runtime/service/runtime.hpp"

#include "identity/schema/identity.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime/schema/header.hpp"
#include "runtime/schema/live_count.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"

#include <vector>

namespace serakki::runtime {

using neon::kNoSlot;
using serakki::slot::Slot;

LiveCount Runtime::job_count() const noexcept {
    return jobs_.count;
}

serakki::slot::Slot Runtime::first_job() const noexcept {
    return jobs_.head;
}

serakki::slot::Slot Runtime::next_job(serakki::slot::Slot job_slot) const noexcept {
    return jobs_.rows[job_slot].next;
}

serakki::slot::Slot Runtime::first_cond_job() const noexcept {
    return jobs_.conditional_head;
}

serakki::slot::Slot Runtime::next_cond_job(serakki::slot::Slot job_slot) const noexcept {
    return jobs_.rows[job_slot].cond_next;
}

const serakki::job::runtime::JobRuntime &Runtime::job(serakki::slot::Slot slot) const noexcept {
    return jobs_.rows[slot];
}

serakki::slot::Slot Runtime::find_job(serakki::identity::Identity id) const noexcept {
    const auto *found_slot = jobs_.by_id.find(id);
    return found_slot ? *found_slot : kNoSlot;
}

serakki::time::Milliseconds Runtime::job_remaining_ms(Slot job_slot) const noexcept {
    const auto &run = jobs_.rows[job_slot];
    if (run.conditional || run.remaining_ms == 0) return run.remaining_ms;
    return run.deadline_ms > header_.job_timeline_ms ? (run.deadline_ms - header_.job_timeline_ms) : 0;
}

}
