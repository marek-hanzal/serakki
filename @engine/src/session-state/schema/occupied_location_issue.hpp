#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"

#include <vector>

namespace serakki::session::state {

    /*
     * More than one Item occupies the same saved Board location. The
     * participants retain their order in the snapshot for the diagnostic.
     */
    struct OccupiedLocationIssue {
        std::vector<identity::Identity> items;
        board::location::Location location{};
    };

} // namespace serakki::session::state
