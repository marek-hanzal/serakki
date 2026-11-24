#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::condition {
    struct Scratch;
}

namespace serakki::item::reference {
    struct Board;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::production::control {

    /*
     * Stops an exact paid Job through its UI control. A missing Job or a
     * Job belonging to another Item returns false before checking the Board
     * reference. The matching Job requires a live owner and an enabled
     * control. Job cancellation runs inside the caller's transaction.
     */
    [[nodiscard]] bool cancel(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::item::reference::Board &owner,
        serakki::identity::Identity job_id,
        serakki::condition::Scratch &conditions
    );

} // namespace serakki::production::control
