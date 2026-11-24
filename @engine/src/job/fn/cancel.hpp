#pragma once

#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::job {

    /*
     * Cancels the admitted live Job and records its cancellation in the
     * caller's transaction. Paid material stays consumed. A hold on the owner
     * refuses cancellation before the Job changes.
     */
    void cancel(serakki::session::Session &session, serakki::record::Records &records, serakki::slot::Slot job_slot);

    /*
     * Stops the exact Job named by its runtime ID and owner. Missing and
     * foreign Jobs return false. A matching Job follows the same hold check
     * and cancellation within the caller's transaction.
     */
    [[nodiscard]] bool cancel(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::identity::Identity owner_id,
        serakki::identity::Identity job_id
    );

} // namespace serakki::job
