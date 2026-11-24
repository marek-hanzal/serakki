#pragma once

#include "drop/schema/plan.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::drop {

    struct ExactCommand;
    struct SemanticCommand;

    /*
     * Resolves the declared source and occupant against the live Board. The
     * semantic form checks Item definitions and the exact form checks revisions.
     * Preview reads the decision, while execution uses the resolved slots and
     * rule from the same classifier after releasing its hold.
     */
    [[nodiscard]] Plan classify(const serakki::session::Session &session, const SemanticCommand &command);
    [[nodiscard]] Plan classify(const serakki::session::Session &session, const ExactCommand &command);

} // namespace serakki::drop
