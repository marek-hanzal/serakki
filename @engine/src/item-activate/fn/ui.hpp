#pragma once

#include "item-activate/schema/result.hpp"

namespace serakki::condition {
    struct Scratch;
}

namespace serakki::item::reference {
    struct Reference;
}

namespace serakki::production::input {
    struct Scratch;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::item::activate {

    /*
     * Applies the trigger of an Item that still matches its semantic reference.
     * Open and a hidden Recipe open Detail directly. A visible Action attempts
     * Production, which surfaces a hold refusal and opens Detail on ordinary
     * unavailability. The caller owns the transaction and publication.
     */
    [[nodiscard]] Result ui(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::item::reference::Reference &item_reference,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    );

} // namespace serakki::item::activate
