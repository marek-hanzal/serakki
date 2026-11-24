#include "job/fn/schedule.hpp"
#include "session/schema/session.hpp"

#include "identity/schema/identity.hpp"
#include "job-handle/schema/job_handle.hpp"
#include "job-handle/schema/job_handle_vector.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/schema/jobs.hpp"
#include "session/schema/header.hpp"
#include "simulation/constant/step_ms.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"
#include "timing-wheel/fn/collect.hpp"
#include "timing-wheel/fn/edit.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/operation.hpp"

#include <vector>

namespace serakki::job {

    using serakki::identity::Identity;
    using serakki::job::handle::JobHandleVector;
    using serakki::simulation::kStepMs;
    using serakki::slot::Slot;

    serakki::time::Milliseconds remaining(
        const serakki::job::Jobs &jobs,
        serakki::time::Milliseconds timeline,
        Slot job_slot
    ) noexcept {
        const auto &run = jobs.rows[job_slot];
        if (run.conditional || run.remaining_ms == 0) {
            return run.remaining_ms;
        }
        return run.deadline_ms > timeline ? (run.deadline_ms - timeline) : 0;
    }

    bool credit(serakki::session::Session &session, Slot job_slot) {
        auto &run = session.jobs.rows[job_slot];
        if (run.remaining_ms == 0) {
            return true;
        }
        if (session.journal.transaction_depth > 0 && !session.journal.applying) {
            session.journal.entries.push_back(
                {
                    .operation = undo::Operation::job_clock,
                    .slot = job_slot,
                    .payload = {.job_clock = {.remaining_ms = run.remaining_ms, .deadline_ms = run.deadline_ms}},
                }
            );
        }
        run.remaining_ms = run.remaining_ms > kStepMs ? run.remaining_ms - kStepMs : 0;
        session.dirty = true;
        return run.remaining_ms == 0;
    }

    void collect(serakki::session::Session &session, Identity cutoff, JobHandleVector &ready_jobs) {
        timing::wheel::collect(session.jobs.wheel, session.header.job_timeline_ms, session.scratch_wheel);
        for (Slot job_slot : session.scratch_wheel) {
            auto &run = session.jobs.rows[job_slot];
            if (!run.alive || run.conditional || run.id > cutoff) {
                continue;
            }
            if (session.journal.transaction_depth > 0 && !session.journal.applying) {
                session.journal.entries.push_back(
                    {
                        .operation = undo::Operation::job_clock,
                        .slot = job_slot,
                        .payload = {.job_clock = {.remaining_ms = run.remaining_ms, .deadline_ms = run.deadline_ms}},
                    }
                );
            }
            run.remaining_ms = 0;
            run.deadline_ms = session.header.job_timeline_ms + kStepMs;
            timing::wheel::rekey(session.jobs.wheel, job_slot, run.deadline_ms);
            ready_jobs.push_back({run.id, job_slot});
            session.dirty = true;
        }
    }

} // namespace serakki::job
