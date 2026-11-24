#pragma once

#include "definition/schema/index.hpp"
#include "outcome/schema/refusal.hpp"

namespace serakki::outcome::plan {
    struct Remove;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::item::remove {

    /*
     * Retires the captured Self and its Inventory tree in the caller's
     * transaction. A retired Self or one with a changed definition is skipped.
     * A hold refuses the attempt before retirement. The caller settles the
     * tree's removal and Self's disappearance with the other Outcome effects.
     */
    [[nodiscard]] serakki::outcome::Status apply(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::outcome::plan::Remove &effect,
        definition::Index expected_definition
    );

} // namespace serakki::item::remove
