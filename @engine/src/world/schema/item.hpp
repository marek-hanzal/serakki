#pragma once

#include "catalog/schema/definition_id.hpp"
#include "counter/schema/counter.hpp"
#include "session/schema/identity.hpp"
#include "work/schema/job.hpp"
#include <cstdint>
#include <limits>
#include <optional>
#include <vector>

namespace serakki {
    using PhysicalSlot = std::uint32_t;
    inline constexpr PhysicalSlot no_slot = std::numeric_limits<PhysicalSlot>::max();

    struct ItemHandle {
        PhysicalSlot slot = no_slot;
        std::uint32_t generation = 0;
        friend bool operator==(ItemHandle, ItemHandle) = default;
    };

    struct BoardLocation {
        Identity space = 0;
        std::uint64_t x = 0;
        std::uint64_t y = 0;
        friend bool operator==(BoardLocation, BoardLocation) = default;
    };

    struct NamedCounter {
        DefinitionId uid = 0;
        CounterReceipt state;
    };

    struct NamedPhase {
        DefinitionId uid = 0;
        std::uint64_t remaining_ms = 0;
    };

    // A terminal capture is a wire value with its own exact values, never a World cache.
    struct CapturedItem {
        Identity id = 0;
        Identity revision = 0;
        Identity hold = 0;
        DefinitionId definition = 0;
        BoardLocation location;
        std::optional<std::vector<NamedCounter>> counters;
        std::optional<std::vector<NamedPhase>> schedule;
    };

    struct RetiredItems {
        std::vector<CapturedItem> items;
        std::vector<CapturedJob> aborted_jobs;
        Identity evacuated_from = 0;
        Identity evacuated_to = 0;
    };
} // namespace serakki
