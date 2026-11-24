#pragma once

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

namespace serakki::receive {

    struct Command;
    struct Result;

    /*
     * Settles internal.applyReceive against the live Session. Admits the two
     * exact, unheld participants and applies their selected contact under the
     * caller's command transaction. Records keep the original snapshots and
     * the survivors so the reply can be written after settlement.
     */
    [[nodiscard]] Result execute(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const Command &command,
        serakki::random::State &random,
        serakki::outcome::Scratch &scratch,
        serakki::production::input::Scratch &inputs
    );

} // namespace serakki::receive
