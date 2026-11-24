#pragma once

namespace serakki::session {
    struct Session;
}

namespace serakki::session::state {
    struct State;

    /*
     * Captures the Session's gameplay values in an independent snapshot.
     * Interaction holds are included so inspection can check the complete
     * live state against the compiled Config.
     */
    [[nodiscard]] State capture(const serakki::session::Session &session);

} // namespace serakki::session::state
