#pragma once

#include "identity/schema/identity.hpp"
#include "location/schema/location.hpp"

namespace serakki::board::location {

/**
 * Address of a cell on one exact Board. The same coordinates can occur on
 * several global or Inventory Spaces, so Items, commands and checkpoints carry
 * the Space identity together with the position.
 */
struct Location {
    /**
     * Runtime identity of the initialized Space whose Board contains the cell.
     * The default zero marks a location whose Space has yet to be resolved.
     */
    identity::Identity space = 0;

    /**
     * Cell position inside that Space's Board. The World uses it to resolve
     * occupancy and rebuild the spatial indexes during restore.
     */
    serakki::location::Location position{};

    friend constexpr bool operator==(Location, Location) noexcept = default;
};

}
