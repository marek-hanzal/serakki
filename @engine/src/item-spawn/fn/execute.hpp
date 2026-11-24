#pragma once

#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"

#include <optional>

namespace serakki::placement {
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

namespace serakki::item::spawn {

    struct Result;

    /*
     * Places one Item around the supplied Board origin, or around the center
     * of the active Space. Records the chosen placement for publication.
     * The caller owns the transaction, candidate random state, and scratch.
     */
    [[nodiscard]] Result execute(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::uid::Uid item_uid,
        const std::optional<serakki::board::location::Location> &origin,
        serakki::random::State &random,
        serakki::placement::Scratch &scratch
    );

} // namespace serakki::item::spawn
