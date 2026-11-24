#pragma once

#include "drop/schema/command.hpp"
#include "drop/schema/result.hpp"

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

namespace serakki::drop {

    /*
     * Settles a Drop within the caller's command transaction. A matching hold
     * is released before classification. A relocation, swap or contact writes
     * Records for publication and returns the references needed by the reply.
     */
    [[nodiscard]] Result execute(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const Command &command,
        serakki::random::State &random,
        serakki::outcome::Scratch &scratch,
        serakki::production::input::Scratch &inputs
    );

} // namespace serakki::drop
