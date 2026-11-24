#pragma once

#include "undo/schema/mark.hpp"
#include "undo/schema/replay_marks.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::undo {

    /*
     * Pins reads to a point in the undo journal for one scope. Requesting an
     * earlier mark temporarily rewinds the live data. Destruction restores the
     * view visible at entry, including the view of an enclosing Pin.
     */
    struct Pin {
        Pin(serakki::session::Session &owner, Mark target);
        ~Pin();
        Pin(const Pin &) = delete;
        Pin &operator=(const Pin &) = delete;

        /* Session whose live view this scope borrows and restores. */
        serakki::session::Session &session;

        /* Cursor visible to the caller at entry, which can already be pinned. */
        Mark entry_mark;

        /* Requested journal mark. Earlier marks trigger a rewind. */
        Mark target_mark;

        /* Side-buffer lengths to restore after replay drops temporary snapshots. */
        ReplayMarks snapshot_marks;
    };

} // namespace serakki::undo
