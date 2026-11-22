#include "runtime-job/schema/jobs.hpp"

#include "identity/schema/identity.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "runtime/schema/live_count.hpp"
#include "slot/schema/slot.hpp"

#include <vector>

namespace serakki::runtime::job {

using neon::kNoSlot;
using serakki::slot::Slot;

LiveCount Jobs::count() const noexcept {
    return live_count;
}

Slot Jobs::first() const noexcept {
    return head;
}

Slot Jobs::next(Slot job_slot) const noexcept {
    return rows[job_slot].next;
}

Slot Jobs::first_conditional() const noexcept {
    return conditional_head;
}

Slot Jobs::next_conditional(Slot job_slot) const noexcept {
    return rows[job_slot].cond_next;
}

const serakki::job::runtime::JobRuntime &Jobs::operator[](Slot job_slot) const noexcept {
    return rows[job_slot];
}

Slot Jobs::find(serakki::identity::Identity job_id) const noexcept {
    const auto *found_slot = by_id.find(job_id);
    return found_slot ? *found_slot : kNoSlot;
}

}
