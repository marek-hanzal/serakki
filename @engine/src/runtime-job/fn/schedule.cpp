#include "runtime/service/runtime.hpp"

#include "identity/schema/identity.hpp"
#include "job-handle/schema/job_handle.hpp"
#include "job-handle/schema/job_handle_vector.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "timing-wheel/fn/collect.hpp"
#include "timing-wheel/fn/edit.hpp"
#include "kernel/types.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "runtime-undo/schema/journal.hpp"
#include "runtime-undo/schema/operation.hpp"
#include "runtime/schema/header.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"

#include <vector>

namespace serakki::runtime {

using neon::kStepMs;
using serakki::identity::Identity;
using serakki::job::handle::JobHandleVector;
using serakki::slot::Slot;

serakki::time::Milliseconds Runtime::job_remaining_ms(Slot job_slot) const noexcept {
    const auto &run = jobs_.rows[job_slot];
    if (run.conditional || run.remaining_ms == 0) return run.remaining_ms;
    return run.deadline_ms > header_.job_timeline_ms ? (run.deadline_ms - header_.job_timeline_ms) : 0;
}

bool Runtime::credit_conditional_job(Slot job_slot) {
    auto &run = jobs_.rows[job_slot];
    if (run.remaining_ms == 0) return true;
    if (journal_.transaction_depth > 0 && !journal_.applying) {
        undo::Entry entry{};
        entry.op = undo::Operation::job_clock;
        entry.slot = job_slot;
        entry.p.u64.a = run.remaining_ms;
        entry.p.u64.b = run.deadline_ms;
        journal_.entries.push_back(entry);
    }
    run.remaining_ms = run.remaining_ms > kStepMs ? run.remaining_ms - kStepMs : 0;
    dirty_ = true;
    return run.remaining_ms == 0;
}

void Runtime::collect_due_unconditional_jobs(Identity cutoff, JobHandleVector &ready_jobs) {
    timing::wheel::collect(jobs_.wheel, header_.job_timeline_ms, scratch_wheel_);
    for (Slot job_slot : scratch_wheel_) {
        auto &run = jobs_.rows[job_slot];
        if (!run.alive || run.conditional || run.id > cutoff) continue;
        if (journal_.transaction_depth > 0 && !journal_.applying) {
            undo::Entry entry{};
            entry.op = undo::Operation::job_clock;
            entry.slot = job_slot;
            entry.p.u64.a = run.remaining_ms;
            entry.p.u64.b = run.deadline_ms;
            journal_.entries.push_back(entry);
        }
        run.remaining_ms = 0;
        run.deadline_ms = header_.job_timeline_ms + kStepMs;
        timing::wheel::rekey(jobs_.wheel, job_slot, run.deadline_ms);
        ready_jobs.push_back({run.id, job_slot});
        dirty_ = true;
    }
}

}
