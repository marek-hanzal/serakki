#pragma once

#include "undo/schema/mark.hpp"
#include "undo/schema/marks.hpp"
#include "undo/schema/replay_marks.hpp"

namespace serakki::session {
    struct Header;
    struct Session;
} // namespace serakki::session

namespace serakki::undo {
    struct Entry;
    struct Journal;
    struct Savepoint;

    /* Returns the end of the draft journal for the next pinned read. */
    [[nodiscard]] serakki::undo::Mark mark(const serakki::undo::Journal &journal) noexcept;

    /* Captures entry and side-buffer lengths for a savepoint. */
    [[nodiscard]] serakki::undo::Marks watermarks(const serakki::undo::Journal &journal) noexcept;

    /* Returns the mark visible to the current reader, including nested rewinds. */
    [[nodiscard]] serakki::undo::Mark cursor(const serakki::undo::Journal &journal) noexcept;

    /* Captures side-buffer lengths so replay can drop temporary snapshots. */
    [[nodiscard]] serakki::undo::ReplayMarks snapshots(const serakki::undo::Journal &journal) noexcept;

    /* Opens a nested savepoint and captures its rollback boundary. */
    serakki::undo::Marks begin(serakki::undo::Journal &journal) noexcept;

    /* Settles one level and releases deferred slots at the outer boundary. */
    void commit(serakki::session::Session &session) noexcept;

    /* Accepts this boundary and disarms its destructor's rollback. */
    void commit(Savepoint &savepoint) noexcept;

    /* Reverses all entries since a savepoint and truncates their snapshots. */
    void rollback(serakki::session::Session &session, undo::Marks marks);

    /* Temporarily reverses entries for a pinned read. */
    void rewind(serakki::session::Session &session, undo::Mark from, undo::Mark to);

    /* Restores the draft view after a pinned read and drops temporary snapshots. */
    void replay(serakki::session::Session &session, undo::Mark from, undo::Mark to, undo::ReplayMarks snap_marks);

    /* Appends one reversible mutation while a draft is recording. */
    void log(serakki::undo::Journal &journal, undo::Entry entry);

    /* Captures clock, navigation and phase as one reversible change. */
    void log(serakki::undo::Journal &journal, const serakki::session::Header &header);

} // namespace serakki::undo
