#include "item-hold/fn/edit.hpp"
#include "identity/fn/issue.hpp"
#include "session/schema/session.hpp"

#include "identity/schema/identity.hpp"
#include "item/schema/items.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/operation.hpp"
#include "slot/schema/slot.hpp"

#include <vector>

namespace serakki::item::hold {

using serakki::identity::Identity;
using serakki::slot::Slot;

Identity issue(serakki::session::Session &session, Slot item_slot) {
    const Identity h = serakki::identity::issue(session.identity_cursor);
    if (session.journal.transaction_depth > 0 && !session.journal.applying) {
        undo::Entry entry{};
        entry.op = undo::Operation::item_hold;
        entry.slot = item_slot;
        entry.p.u64.a = session.items.holds[item_slot];
        session.journal.entries.push_back(entry);
    }
    session.items.holds[item_slot] = h;
    session.dirty = true;
    return h;
}

void clear(serakki::session::Session &session, Slot item_slot) {
    if (session.items.holds[item_slot] == 0) return;
    if (session.journal.transaction_depth > 0 && !session.journal.applying) {
        undo::Entry entry{};
        entry.op = undo::Operation::item_hold;
        entry.slot = item_slot;
        entry.p.u64.a = session.items.holds[item_slot];
        session.journal.entries.push_back(entry);
    }
    session.items.holds[item_slot] = 0;
    session.dirty = true;
}

}
