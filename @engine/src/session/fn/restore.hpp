#pragma once

namespace serakki::session {
    struct Session;

    namespace state {
        struct State;
    }

    /*
     * Restores a fresh Session from state validated against its compiled Config.
     * Space layouts must exist before Items can occupy them, and Job owners
     * must exist before their remaining work can be scheduled. Restoring the
     * Session also reinstalls Atmosphere overrides and arms the Interval timers
     * so the Session can resume simulation from the checkpoint.
     */
    void restore(Session &session, const state::State &state);

} // namespace serakki::session
