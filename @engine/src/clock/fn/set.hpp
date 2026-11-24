#pragma once

namespace serakki {
    namespace clock {
        struct Clock;
    } // namespace clock
} // namespace serakki

namespace serakki::session {
    struct Session;
}

namespace serakki::clock {

    /* Sets the clock and journals the previous value when it changes. */
    void set(serakki::session::Session &session, serakki::clock::Clock time);

} // namespace serakki::clock
