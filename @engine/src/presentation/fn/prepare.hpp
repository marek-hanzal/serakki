#pragma once

#include "presentation/schema/delta.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::presentation {

    struct Command;
    struct Scratch;
    struct State;

    /*
     * Reads the settled Session inside the savepoint and prepares the visible
     * changes. Counter limits and the pending fact budget are resolved before
     * Session commits and publishes the delta.
     */
    [[nodiscard]] Delta prepare(
        const State &state,
        const serakki::session::Session &session,
        const Command &command,
        Scratch &scratch
    );

} // namespace serakki::presentation
