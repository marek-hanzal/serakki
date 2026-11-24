#include "item-hold/fn/edit.hpp"
#include "identity/fn/issue.hpp"
#include "session/schema/session.hpp"

#include "identity/schema/identity.hpp"
#include "item/schema/items.hpp"
#include "slot/schema/slot.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/operation.hpp"

#include <vector>

namespace serakki::item::hold {

    using serakki::identity::Identity;
    using serakki::slot::Slot;

    Identity issue(serakki::session::Session &session, Slot item_slot) {
        const Identity h = serakki::identity::issue(session.identity_cursor);
        if (session.journal.transaction_depth > 0 && !session.journal.applying) {
            session.journal.entries.push_back(
                {
                    .operation = undo::Operation::item_hold,
                    .slot = item_slot,
                    .payload = {.item_hold = session.items.holds[item_slot]},
                }
            );
        }
        session.items.holds[item_slot] = h;
        session.dirty = true;
        return h;
    }

    void clear(serakki::session::Session &session, Slot item_slot) {
        if (session.items.holds[item_slot] == 0) {
            return;
        }
        if (session.journal.transaction_depth > 0 && !session.journal.applying) {
            session.journal.entries.push_back(
                {
                    .operation = undo::Operation::item_hold,
                    .slot = item_slot,
                    .payload = {.item_hold = session.items.holds[item_slot]},
                }
            );
        }
        session.items.holds[item_slot] = 0;
        session.dirty = true;
    }

} // namespace serakki::item::hold
