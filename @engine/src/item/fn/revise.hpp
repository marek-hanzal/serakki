#pragma once

#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::item {

    /* Issues and journals a new Item revision without changing its location. */
    serakki::identity::Identity revise(serakki::session::Session &session, serakki::slot::Slot item_slot);

} // namespace serakki::item
