#include "condition/fn/live.hpp"
#include "board-location/schema/location.hpp"
#include "condition/schema/context.hpp"
#include "item/schema/items.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "undo/fn/journal.hpp"

#include <optional>
#include <vector>

namespace serakki::condition {

    Context live(serakki::session::Session &session, serakki::slot::Slot owner_slot) {
        const auto &items = session.items;
        const auto mark = serakki::undo::mark(session.journal);
        return {
            session,
            mark,
            mark,
            mark,
            owner_slot,
            items.ids[owner_slot],
            items.locations[owner_slot],
        };
    }

} // namespace serakki::condition
