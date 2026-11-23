#include "undo/fn/journal.hpp"
#include "undo/service/savepoint.hpp"
#include "session/schema/session.hpp"
#include "undo/schema/marks.hpp"

namespace serakki::undo {

Savepoint::Savepoint(serakki::session::Session &session) noexcept
    : session_(&session), marks_(serakki::undo::begin(session.journal)), dirty_at_entry_(session.dirty) {}

Savepoint::~Savepoint() {
    if (session_) {
        serakki::undo::rollback(*session_, marks_);
        session_->dirty = dirty_at_entry_;
    }
}

void Savepoint::commit() noexcept {
    if (session_) {
        serakki::undo::commit(*session_);
        session_ = nullptr;
    }
}

}
