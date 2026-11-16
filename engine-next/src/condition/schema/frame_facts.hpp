#pragma once

#include "catalog/schema/definition_id.hpp"
#include "world/service/world.hpp"

#include <optional>

namespace serakki::next {
struct SelfReceipt {
    WorldRead world;
    ItemHandle item;
};

// Population, captured Self, and context geometry/environment deliberately own
// separate observations. A newborn Self can be absent from the population.
struct FrameFacts {
    WorldRead population;
    std::optional<SelfReceipt> self;
    Identity subject_id = 0;
    std::optional<BoardLocation> origin;
    WorldRead context;
    CatalogReference author;
};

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
} // namespace serakki::next
