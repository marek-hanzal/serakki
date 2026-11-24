#include "clock/fn/set.hpp"

#include "clock/schema/clock.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "undo/fn/journal.hpp"

namespace serakki::clock {

    using serakki::clock::Clock;

    void set(serakki::session::Session &session, Clock time) {
        if (session.header.time == time) {
            return;
        }
        serakki::undo::log(session.journal, session.header);
        session.header.time = time;
        session.dirty = true;
    }

} // namespace serakki::clock
