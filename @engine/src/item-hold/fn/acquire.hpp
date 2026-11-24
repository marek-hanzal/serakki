#pragma once

#include "item-hold/schema/hold.hpp"

#include <optional>

namespace serakki::item::reference {
    struct Board;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::item::hold {

    /*
     * Issues a hold for an unheld Item that still matches its Board reference.
     * A stale reference or an existing hold returns an empty result. The
     * caller owns the transaction and publication.
     */
    [[nodiscard]] std::optional<Hold> acquire(
        serakki::session::Session &session,
        const serakki::item::reference::Board &item_reference
    );

} // namespace serakki::item::hold
