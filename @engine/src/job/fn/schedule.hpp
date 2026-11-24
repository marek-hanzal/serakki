#pragma once

#include "identity/schema/identity.hpp"
#include "job-handle/schema/job_handle_vector.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"

namespace serakki::job {
    struct Jobs;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::job {

    /* Reads remaining work at the supplied Job horizon. */
    [[nodiscard]] serakki::time::Milliseconds remaining(
        const serakki::job::Jobs &jobs,
        serakki::time::Milliseconds timeline,
        serakki::slot::Slot job_slot
    ) noexcept;

    /* Credits an eligible Run while Job and reports readiness, including retry at zero. */
    [[nodiscard]] bool credit(serakki::session::Session &session, serakki::slot::Slot job_slot);

    /* Collects eligible due Jobs and schedules retries for unpaid Outcomes. */
    void collect(
        serakki::session::Session &session,
        serakki::identity::Identity cutoff,
        serakki::job::handle::JobHandleVector &ready_jobs
    );

} // namespace serakki::job
