#pragma once

#include "definition/schema/index.hpp"
#include "outcome/schema/refusal.hpp"

namespace serakki::outcome::plan {
    struct Placement;
}

namespace serakki::placement {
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

namespace serakki::outcome::placement {

    /*
     * Applies one selected Placement within the caller's transaction. Finds
     * the live destination, plans distinct cells, then relocates the captured
     * Self or spawns the selected Items in plan order. The caller settles any
     * Space initialization, placement writes and Records with the Outcome.
     */
    [[nodiscard]] Status apply(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::outcome::plan::Placement &effect,
        definition::Index expected_definition,
        serakki::random::State &random,
        serakki::placement::Scratch &scratch
    );

} // namespace serakki::outcome::placement
