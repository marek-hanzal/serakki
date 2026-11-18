#pragma once

#include "catalog/service/catalog.hpp"
#include "condition/schema/condition_result.hpp"
#include "condition/schema/frame_facts.hpp"

#include <cstdint>
#include <vector>

namespace serakki {
    // One sequential operation scratch, retained across calls. Immutable programs
    // provide their maximum group depth; evaluation allocates no per-rule objects.
    class Conditions {
      public:
        explicit Conditions(const Catalog &catalog);
        [[nodiscard]] ConditionResult evaluate(CatalogReference condition, const FrameFacts &facts,
                                               bool explain = false);
        [[nodiscard]] ConditionResult evaluate(DefinitionId uid, const FrameFacts &facts,
                                               bool explain = false);

      private:
        struct GroupReduction {
            std::uint32_t head = 0;
            std::uint32_t first = missing_catalog_slot;
            std::uint32_t rejected = missing_catalog_slot;
        };

        [[nodiscard]] ConditionResult execute(const ConditionProgram *program, DefinitionId uid,
                                              const FrameFacts &facts, bool explain);
        const Catalog &catalog_;
        std::vector<GroupReduction> groups_;
    };
} // namespace serakki
