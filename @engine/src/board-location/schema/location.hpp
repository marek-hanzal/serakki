#pragma once

#include "identity/schema/identity.hpp"
#include "location/schema/location.hpp"

namespace serakki::board::location {

    /**
     * Extends a cell's coordinates with the identity of its Board's Space.
     * Items, commands and checkpoints use that identity to resolve the exact
     * Space instance for occupancy checks and restore.
     */
    struct Location : serakki::location::Location {
        /**
         * Session identity of the initialized Space whose Board contains the cell.
         * The default zero marks a location whose Space has yet to be resolved.
         */
        identity::Identity space = 0;

        friend constexpr bool operator==(Location, Location) noexcept = default;
    };

} // namespace serakki::board::location
