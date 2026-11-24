#pragma once

#include <cstdint>

namespace serakki {
    namespace board {
        namespace observation {
            struct Board;
        } // namespace observation
    } // namespace board
} // namespace serakki

namespace serakki::presentation {
    struct State;
}

namespace serakki::condition {
    struct Scratch;
}

namespace serakki::production::input {
    struct Scratch;
}

namespace serakki::interaction::view {
    struct View;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::skb3::publication {

    /*
     * The settled Session and the host's previous observation for one
     * publication read. Projection can consult Session with temporary read
     * fences. The previous Board constrains which incremental hints apply.
     */
    struct Reply {
        const serakki::presentation::State &presentation;
        serakki::session::Session &session;
        /* Session buffer for Condition gates and their blocking witnesses. */
        serakki::condition::Scratch &conditions;

        /* Session buffer for checking Recipe material readiness. */
        serakki::production::input::Scratch &inputs;
        const serakki::board::observation::Board *previous;

        /* Committed gesture view borrowed from the Session for this read. */
        const serakki::interaction::view::View *interaction;
        std::uint64_t sequence;
        bool simple_mode;
    };

} // namespace serakki::skb3::publication
