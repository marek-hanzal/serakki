#pragma once

#include "board-location/schema/location.hpp"
#include "movement/movement.hpp"

#include <optional>

namespace serakki::interaction::view {

/*
 * The Board cell and occupant the host targets. Preview and settlement
 * can compare that observation with current Runtime.
 */
struct Target {
    serakki::board::location::Location location{};
    std::optional<neon::SemanticDropOccupant> occupant;
};

}
