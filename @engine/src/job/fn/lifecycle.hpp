#pragma once

#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "time/schema/milliseconds.hpp"
#include "undo/schema/job_snapshot.hpp"

namespace serakki::job {
    struct Jobs;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::job {

    /* Installs a run with supplied identity and remaining time for an admitted owner. */
    serakki::slot::Slot insert(
        serakki::session::Session &session,
        serakki::identity::Identity id,
        serakki::slot::Slot owner_slot,
        definition::Index recipe_idx,
        serakki::time::Milliseconds duration_ms,
        serakki::time::Milliseconds remaining_ms
    );

    /* Issues and journals a fresh run of a compiled Recipe. */
    serakki::slot::Slot create(
        serakki::session::Session &session,
        serakki::slot::Slot owner_slot,
        definition::Index recipe_idx
    );

    /* Captures a Job and its checkpoint neighbors for undo. */
    serakki::undo::JobSnapshot snapshot(const serakki::job::Jobs &jobs, serakki::slot::Slot job_slot) noexcept;

    /* Removes a Job from its identity, owner and scheduling indexes. */
    void detach(serakki::session::Session &session, serakki::slot::Slot job_slot);

    /* Journals and retires a Job, deferring slot reuse inside the transaction. */
    void erase(serakki::session::Session &session, serakki::slot::Slot job_slot);

} // namespace serakki::job
