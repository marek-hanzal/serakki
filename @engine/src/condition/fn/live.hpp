#pragma once

#include "condition/schema/context.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::condition {

    /*
     * Binds a Condition to its live Item owner. Population, origin, and Self
     * all read the current undo mark, so a projection sees one consistent view.
     */
    [[nodiscard]] Context live(serakki::session::Session &session, serakki::slot::Slot owner_slot);

} // namespace serakki::condition
