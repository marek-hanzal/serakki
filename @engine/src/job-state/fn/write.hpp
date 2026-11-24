#pragma once

#include "slot/schema/slot.hpp"

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::job::state {
    struct JobState;
}

namespace serakki::job::state::skb3 {

    /*
     * Appends the captured Job ID, owner Item ID, Production line UID, total
     * duration and remaining work. Both times are simulation milliseconds.
     * A command reply supplies its capture so the payload describes the Job
     * at the point when the operation produced it.
     */
    void write(serakki::skb3::Writer &writer, const JobState &job);

    /*
     * Appends the same JobState for a live slot in a checkpoint or Studio
     * inspection. Resolves the owner Item ID and Production line UID from
     * Session and Config and reads the remaining work at the time of the query.
     */
    void write(serakki::skb3::Writer &writer, const serakki::session::Session &session, serakki::slot::Slot job_slot);

} // namespace serakki::job::state::skb3
