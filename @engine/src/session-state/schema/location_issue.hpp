#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"

namespace serakki::session::state {

    /*
     * The saved coordinates of an Item fall outside the Space's active
     * Board layout.
     */
    struct LocationIssue {
        identity::Identity item = 0;
        board::location::Location location{};
    };

} // namespace serakki::session::state
