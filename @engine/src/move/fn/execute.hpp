#pragma once

#include "outcome/schema/refusal.hpp"
#include "undo/schema/mark.hpp"

#include <cstdint>

namespace serakki::production::input {
    struct Scratch;
}

namespace serakki::outcome {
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

namespace serakki::move {

    struct Selection;

    /*
     * Applies one Move Outcome in the caller's transaction. With allowance left,
     * a live, unheld Self uses one evaluation before asking Routing for a step.
     * The step either relocates the Item or applies the selected contact. For a
     * contact, population predicates use the caller's mark and Move records
     * are reserved before the contact's effects.
     */
    [[nodiscard]] serakki::outcome::Status execute(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const Selection &selection,
        serakki::undo::Mark population_mark,
        serakki::random::State &random,
        std::uint16_t &remaining_moves,
        serakki::outcome::Scratch &scratch,
        serakki::production::input::Scratch &inputs
    );

} // namespace serakki::move
