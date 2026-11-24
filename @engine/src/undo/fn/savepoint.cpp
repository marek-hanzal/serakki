#include "undo/fn/journal.hpp"
#include "session/schema/session.hpp"
#include "undo/schema/marks.hpp"
#include "undo/schema/savepoint.hpp"

namespace serakki::undo {

Savepoint::Savepoint(serakki::session::Session &owner) noexcept
    : session(&owner), marks(serakki::undo::begin(owner.journal)), dirty_at_entry(owner.dirty) {}

Savepoint::~Savepoint() {
    if (session) {
        serakki::undo::rollback(*session, marks);
        session->dirty = dirty_at_entry;
    }
}

void commit(Savepoint &savepoint) noexcept {
    if (savepoint.session) {
        serakki::undo::commit(*savepoint.session);
        savepoint.session = nullptr;
    }
}

}
