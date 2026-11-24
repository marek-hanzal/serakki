#pragma once

#include "outcome/schema/refusal.hpp"

namespace serakki::outcome::plan {
    struct Navigation;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::space::navigation {

    /*
     * Applies a selected navigation inside the caller's transaction. Previous
     * uses its captured Space identity and skips a missing target. Global and
     * Inventory destinations can initialize a Space. A changed current Space
     * appends a Navigation Record for command settlement.
     */
    [[nodiscard]] serakki::outcome::Status apply(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::outcome::plan::Navigation &effect
    );

} // namespace serakki::space::navigation
