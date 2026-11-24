#include "playlist/fn/select.hpp"

#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "uid/schema/uid.hpp"
#include "undo/fn/journal.hpp"

namespace serakki {
    namespace clock {
        struct Clock;
    } // namespace clock
} // namespace serakki

namespace serakki::playlist {

    using serakki::clock::Clock;

    void select(serakki::session::Session &session, serakki::uid::Uid uid) {
        if (session.header.playlist_uid == uid) {
            return;
        }
        serakki::undo::log(session.journal, session.header);
        session.header.playlist_uid = uid;
        session.dirty = true;
    }

} // namespace serakki::playlist
