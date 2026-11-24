#include "item/fn/revise.hpp"
#include "identity/fn/issue.hpp"
#include "session/schema/session.hpp"

#include "identity/schema/identity.hpp"
#include "item/schema/items.hpp"
#include "slot/schema/slot.hpp"
#include "undo/schema/entry.hpp"
#include "undo/schema/journal.hpp"
#include "undo/schema/operation.hpp"

#include <vector>

namespace serakki::item {

    using serakki::identity::Identity;
    using serakki::slot::Slot;

    Identity revise(serakki::session::Session &session, Slot item_slot) {
        const Identity next = serakki::identity::issue(session.identity_cursor);
        if (session.journal.transaction_depth > 0 && !session.journal.applying) {
            session.journal.entries.push_back(
                {
                    .operation = undo::Operation::item_rev,
                    .slot = item_slot,
                    .payload = {.item_revision = session.items.revisions[item_slot]},
                }
            );
        }
        session.items.revisions[item_slot] = next;
        session.dirty = true;
        return next;
    }

} // namespace serakki::item
