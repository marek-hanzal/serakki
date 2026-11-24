#pragma once

#include "outcome/schema/refusal.hpp"
#include "slot/schema/slot.hpp"
#include "undo/schema/mark.hpp"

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

namespace serakki::contact {

    struct Rule;

    /*
     * Applies a selected contact to its source and target slots. Both branches
     * select Outcomes before the first write. Population predicates use the
     * caller's mark, while Self and contact context use the pre-contact state.
     * The rule owner's side runs first. If application fails, the Session
     * savepoint rolls back and the branch Records are discarded. The caller
     * owns the contact record and settles random draws with the command.
     */
    [[nodiscard]] serakki::outcome::Status apply(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::undo::Mark population_mark,
        serakki::slot::Slot source_slot,
        serakki::slot::Slot target_slot,
        const Rule &rule,
        serakki::random::State &random,
        serakki::outcome::Scratch &scratch,
        serakki::production::input::Scratch &inputs
    );

} // namespace serakki::contact
