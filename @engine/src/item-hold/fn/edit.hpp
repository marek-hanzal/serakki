#pragma once

#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::item::hold {

    /* Issues a hold for an admitted Item and journals the previous hold. */
    serakki::identity::Identity issue(serakki::session::Session &session, serakki::slot::Slot item_slot);

    /* Clears and journals the current hold on an admitted Item. */
    void clear(serakki::session::Session &session, serakki::slot::Slot item_slot);

} // namespace serakki::item::hold
