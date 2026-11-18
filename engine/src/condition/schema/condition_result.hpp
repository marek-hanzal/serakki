#pragma once

#include "catalog/schema/definition_id.hpp"

namespace serakki {
    struct RuleWitness {
        DefinitionId group_uid = 0;
        std::uint32_t rule_index = missing_catalog_slot;
    };

    struct ConditionResult {
        bool active = false;
        DefinitionId condition_uid = 0;
        RuleWitness witness;
        bool has_hint = false;
    };
} // namespace serakki
