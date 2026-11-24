#pragma once

#include "outcome/schema/refusal.hpp"

namespace serakki::outcome::plan {
    struct Reset;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::space::reset {

    /*
     * Installs the compiled layout inside the caller's transaction. A named
     * Global target must exist when this effect runs, including when navigation
     * initialized it earlier in the same Outcome. An implicit target uses its
     * captured Space identity and skips a retired Space.
     */
    [[nodiscard]] serakki::outcome::Status apply(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::outcome::plan::Reset &effect
    );

} // namespace serakki::space::reset
