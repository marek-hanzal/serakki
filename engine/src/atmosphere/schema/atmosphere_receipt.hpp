#pragma once

#include "catalog/schema/definition_id.hpp"
#include "session/schema/identity.hpp"

#include <optional>

namespace serakki {
    struct AtmosphereTransitionReceipt {
        DefinitionId from = 0;
        double duration = 0;
        double elapsed = 0;
    };

    struct AtmosphereReceipt {
        Identity space = 0;
        DefinitionId target = 0;
        std::optional<AtmosphereTransitionReceipt> transition;
    };
} // namespace serakki
