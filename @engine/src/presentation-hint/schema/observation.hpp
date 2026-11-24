#pragma once

#include <cstdint>

namespace serakki::board::observation {
    struct Board;
}

namespace serakki::board::view {
    struct View;
}

namespace serakki::detail::subject {
    struct Subject;
}

namespace serakki::presentation::hint {

    /*
     * The two Board observations and Detail watch available during one
     * synchronous publication read.
     */
    struct Observation {
        /* Board being published, absent for a read without Board observation. */
        const serakki::board::view::View *board = nullptr;

        /* Last Board applied by the host, used for departed actors and origins. */
        const serakki::board::observation::Board *previous = nullptr;

        /* Detail watch that can receive Job starts during a Detail-only read. */
        const serakki::detail::subject::Subject *watched = nullptr;

        /* Current Board lifetime, which must match the previous observation. */
        std::uint64_t epoch = 0;

        /* An outstanding reset suppresses incremental hints. */
        bool reset_pending = false;
    };

} // namespace serakki::presentation::hint
