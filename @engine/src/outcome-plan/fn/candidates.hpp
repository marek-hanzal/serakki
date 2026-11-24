#pragma once

#include "definition/schema/index.hpp"

#include <cstdint>
#include <vector>

namespace serakki::query {
    enum class Reach : std::uint8_t;
}

namespace serakki::board::location {
    struct Location;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::outcome::plan {

    struct OrderCandidate;

    /*
     * Appends matching Order targets from the origin Board in the active
     * population snapshot. Each Order gets its own range ranked by distance,
     * row, column and identity.
     */
    void candidates(
        const serakki::session::Session &session,
        const serakki::board::location::Location &origin,
        definition::Index item_idx,
        query::Reach reach,
        std::vector<OrderCandidate> &output
    );

} // namespace serakki::outcome::plan
