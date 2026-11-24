#include "undo/schema/pin.hpp"
#include "session/schema/session.hpp"
#include "undo/fn/journal.hpp"
#include "undo/schema/mark.hpp"
#include "undo/schema/replay_marks.hpp"

namespace serakki::undo {

    Pin::Pin(serakki::session::Session &owner, Mark target)
        : session(owner), entry_mark(serakki::undo::cursor(owner.journal)), target_mark(target),
          snapshot_marks(serakki::undo::snapshots(owner.journal)) {
        if (target_mark < entry_mark) {
            serakki::undo::rewind(session, entry_mark, target_mark);
        }
    }

    /* Reads at the current mark only need this comparison on scope exit. */
    [[gnu::always_inline]] Pin::~Pin() {
        if (target_mark < entry_mark) {
            serakki::undo::replay(session, target_mark, entry_mark, snapshot_marks);
        }
    }

} // namespace serakki::undo
