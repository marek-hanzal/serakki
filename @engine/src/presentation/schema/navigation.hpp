#pragma once

#include <cstdint>

namespace serakki::presentation {

    /*
     * Pending live navigation for the observed Board.
     */
    struct Navigation {
        /* Sequence the host acknowledges after applying the navigation. */
        std::uint64_t sequence;

        /* The destination Space was initialized by the command. */
        bool initialized;
    };

} // namespace serakki::presentation
