#pragma once

#include "identity/schema/identity.hpp"
#include "presentation-fact/schema/payload.hpp"

#include <cstdint>
#include <variant>

namespace serakki::presentation::fact {

    /*
     * Pending until its sequence is acknowledged or the observation resets.
     * A publication borrows this fact only during its synchronous read.
     */
    struct Fact {
        /* Commit sequence used to retire facts after acknowledgement. */
        std::uint64_t sequence = 0;

        /* Space identity where a Board may display this fact. */
        serakki::identity::Identity space = 0;

        /* Exact actor references or cue that a hint can render. */
        Payload payload;
    };

} // namespace serakki::presentation::fact
