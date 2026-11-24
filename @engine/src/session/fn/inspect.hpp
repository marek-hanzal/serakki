#pragma once

namespace serakki::skb3 {
    struct Writer;
}

namespace serakki::session {

    struct Session;

    /*
     * Checks a snapshot of committed gameplay and the live indexes against
     * their invariants. The inspection reply includes any detected issue.
     */
    void inspect(const Session &session, skb3::Writer &writer);

} // namespace serakki::session
