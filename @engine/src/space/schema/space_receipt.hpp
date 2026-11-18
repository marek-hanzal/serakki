#pragma once

#include "catalog/schema/definition_id.hpp"
#include "session/schema/identity.hpp"

namespace serakki {
    struct SpaceReceipt {
        Identity id = 0;
        Identity owner = 0;
        DefinitionId creating = 0;
        DefinitionId active = 0;
    };
} // namespace serakki
