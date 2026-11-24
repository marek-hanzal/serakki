#pragma once

#include "outcome/schema/refusal.hpp"

namespace serakki::condition {
    struct Scratch;
}

namespace serakki::production::input {
    struct Scratch;
}

namespace serakki::outcome::plan {
    struct Order;
    struct Plan;
} // namespace serakki::outcome::plan

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::production::order {

    /*
     * Applies one planned Order inside the caller's transaction. A direct Order
     * skips a retired Self or one whose definition changed. A query Order tries
     * captured candidates in order, checking that each still has the planned
     * identity and definition. Gates use the plan's read marks. A refused Self
     * start or an exhausted query rejects the Outcome and lets the caller roll
     * back its effects.
     */
    [[nodiscard]] serakki::outcome::Status apply(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::outcome::plan::Order &order,
        const serakki::outcome::plan::Plan &plan,
        serakki::condition::Scratch &condition_scratch,
        serakki::production::input::Scratch &inputs
    );

} // namespace serakki::production::order
