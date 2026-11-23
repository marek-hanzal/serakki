#include "item/fn/revise.hpp"
#include "identity/fn/issue.hpp"
#include "session/schema/session.hpp"

#include "identity/schema/identity.hpp"
#include "item/schema/items.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/operation.hpp"
#include "slot/schema/slot.hpp"

#include <vector>

namespace serakki::item {

using serakki::identity::Identity;
using serakki::slot::Slot;

Identity revise(serakki::session::Session &session, Slot item_slot) {
    const Identity next = serakki::identity::issue(session.identity_cursor);
    if (session.journal.transaction_depth > 0 && !session.journal.applying) {
        undo::Entry entry{};
        entry.op = undo::Operation::item_rev;
        entry.slot = item_slot;
        entry.p.u64.a = session.items.revisions[item_slot];
        session.journal.entries.push_back(entry);
    }
    session.items.revisions[item_slot] = next;
    session.dirty = true;
    return next;
}

}
