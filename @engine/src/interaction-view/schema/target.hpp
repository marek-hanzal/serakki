#pragma once

#include "board-location/schema/location.hpp"
#include "drop/schema/semantic_occupant.hpp"

#include <optional>

namespace serakki::interaction::view {

    /*
     * The Board cell and occupant the host targets. Preview and settlement
     * can compare that observation with current Session.
     */
    struct Target {
        serakki::board::location::Location location{};
        std::optional<serakki::drop::SemanticOccupant> occupant;
    };

} // namespace serakki::interaction::view
