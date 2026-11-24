#include "space-navigation/fn/history.hpp"

#include "identity/schema/identity.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space/fn/find.hpp"
#include "undo/fn/journal.hpp"

namespace serakki {
    namespace clock {
        struct Clock;
    } // namespace clock
} // namespace serakki

namespace serakki::space::navigation {

    using serakki::clock::Clock;
    using serakki::identity::Identity;
    using serakki::slot::kNoSlot;

    void set_current(serakki::session::Session &session, Identity space) {
        if (session.header.current_space == space) {
            return;
        }
        serakki::undo::log(session.journal, session.header);
        session.header.current_space = space;
        session.dirty = true;
    }

    void set_previous(serakki::session::Session &session, Identity space) {
        if (session.header.previous_space == space) {
            return;
        }
        serakki::undo::log(session.journal, session.header);
        session.header.previous_space = space;
        session.dirty = true;
    }

    void settle(serakki::session::Session &session, Identity original_current) {
        if (original_current != 0 && original_current != session.header.current_space &&
            serakki::space::find(session.spaces, original_current) != kNoSlot) {
            serakki::space::navigation::set_previous(session, original_current);
        }
    }

} // namespace serakki::space::navigation
