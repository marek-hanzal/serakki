#include "undo/fn/journal.hpp"
#include "undo/service/rewind_guard.hpp"
#include "undo/schema/mark.hpp"
#include "session/schema/session.hpp"
#include "undo/schema/replay_marks.hpp"

namespace serakki::undo {

RewindGuard::RewindGuard(serakki::session::Session &session, Mark pin)
    : session_(session), from_(serakki::undo::cursor(session.journal)), to_(pin), marks_(serakki::undo::snapshots(session.journal)) {
    if (to_ < from_) serakki::undo::rewind(session_, from_, to_);
}

/* Reads at the current mark only need this comparison on scope exit. */
[[gnu::always_inline]] RewindGuard::~RewindGuard() {
    if (to_ < from_) serakki::undo::replay(session_, to_, from_, marks_);
}

}
