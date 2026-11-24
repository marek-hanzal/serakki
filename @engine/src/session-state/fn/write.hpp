#pragma once

#include "session-state/schema/issue.hpp"

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::session::state::skb3 {

    /*
     * Appends the shared SKB3 State payload directly from the live Session
     * for a durable checkpoint or a Studio world inspection. The Session
     * indexes give the order of Spaces, Items, Jobs and Atmosphere overrides.
     * Studio includes active interaction holds. Checkpoints pass false for
     * include_hold so transient pointer ownership stays out of saved state.
     */
    void write(serakki::skb3::Writer &writer, const serakki::session::Session &session, bool include_hold = true);

    /*
     * Appends one State validation issue to a runtime-invalid response. The
     * enclosing Failure supplies its code and the number of issues.
     */
    void write(serakki::skb3::Writer &writer, const Issue &issue);

} // namespace serakki::session::state::skb3
