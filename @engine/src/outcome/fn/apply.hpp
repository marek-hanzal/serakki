#pragma once

#include "outcome/schema/refusal.hpp"

namespace serakki::production::input {
    struct Scratch;
}

namespace serakki::random {
    struct State;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::outcome::plan {
    struct Plan;
}

namespace serakki::outcome {

    struct Scratch;

    /*
     * Applies a selected plan in authored order inside the caller's
     * transaction. A retired origin ends application. The Move allowance and
     * the last Replace lineage belong to this plan's application.
     */
    [[nodiscard]] Status apply(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::outcome::plan::Plan &plan,
        serakki::random::State &random,
        Scratch &scratch,
        serakki::production::input::Scratch &inputs
    );

} // namespace serakki::outcome
