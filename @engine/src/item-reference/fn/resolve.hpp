#pragma once

#include "slot/schema/slot.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::item::reference {

    struct Reference;

    /*
     * Resolves an Item reference against the live Session. Exact references
     * distinguish a missing identity from a stale revision. Board references
     * report a conflict if the identity, definition, or cell differs.
     */
    [[nodiscard]] serakki::slot::Slot resolve(
        const serakki::session::Session &session,
        const Reference &item_reference
    );

} // namespace serakki::item::reference
