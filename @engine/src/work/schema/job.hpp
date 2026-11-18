#pragma once

#include "catalog/schema/definition_id.hpp"
#include "session/schema/identity.hpp"

namespace serakki {
    struct JobHandle {
        std::uint32_t slot = UINT32_MAX;
        Identity id = 0;
        friend bool operator==(JobHandle, JobHandle) = default;
    };

    // Already-paid work carries its actual admitted duration, independently of the
    // current authored recipe duration or gate truth.
    struct PaidJob {
        Identity id = 0;
        Identity owner = 0;
        DefinitionId recipe = 0;
        std::uint64_t duration_ms = 0;
        std::uint64_t remaining_ms = 0;
    };

    struct CapturedJob {
        PaidJob job;
        Identity space = 0;
        DefinitionId owner_definition = 0;
    };
} // namespace serakki
