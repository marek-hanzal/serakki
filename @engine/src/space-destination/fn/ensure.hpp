#pragma once

#include "identity/schema/identity.hpp"
#include "outcome/schema/refusal.hpp"
#include "slot/schema/slot.hpp"

#include <expected>

namespace serakki::definition {
    struct Reference;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::space::destination {

    /*
     * Finds or initializes a Global Space or an Item's Inventory for an
     * Outcome with an admitted definition. Owner zero selects a Global
     * Space. A missing Inventory owner yields kNoSlot. An existing
     * Inventory is usable when its owner is held. Initializing a Space appends
     * its Record inside the caller's transaction.
     */
    [[nodiscard]] std::expected<serakki::slot::Slot, serakki::outcome::Refusal> ensure(
        serakki::session::Session &session,
        serakki::record::Records &records,
        definition::Reference definition,
        serakki::identity::Identity owner_id
    );

} // namespace serakki::space::destination
