#pragma once

#include "world/schema/item.hpp"
#include <cstdint>
#include <variant>

namespace serakki {
    struct PlacementRecord {
        Identity item = 0, origin = 0;
        DefinitionId definition = 0;
        BoardLocation previous, location;
    };

    struct CreationRecord {
        Identity item = 0, origin = 0;
        DefinitionId definition = 0;
        BoardLocation location;
    };

    struct RemovalRecord {
        std::uint32_t capture = 0;
    };

    struct CounterRecord {
        Identity item = 0;
        DefinitionId definition = 0, counter = 0;
        CounterReceipt previous, state;
    };

    struct MovementRecord {
        Identity item = 0;
        DefinitionId definition = 0;
        BoardLocation previous, location;
    };

    struct SwapRecord {
        Identity source = 0, target = 0;
        DefinitionId source_definition = 0, target_definition = 0;
        BoardLocation source_location, target_location;
    };

    struct InteractionRecord {
        Identity space = 0, source = 0, target = 0;
        DefinitionId source_definition = 0, target_definition = 0, rule = 0;
        bool receive = false, via_move = false;
        BoardLocation target_location;
    };

    struct ConsumptionRecord {
        Identity space = 0, source = 0, consumer = 0;
        DefinitionId definition = 0;
        BoardLocation location;
    };
    enum class WorkEvent : std::uint8_t { admitted, completed, owner_removed, cancelled };

    struct WorkRecord {
        WorkEvent event = WorkEvent::admitted;
        Identity space = 0, job = 0, owner = 0;
        DefinitionId definition = 0, recipe = 0;
    };

    struct ResetRecord {
        Identity space = 0;
        DefinitionId definition = 0;
        // Initial Board construction still resets visuals; only an explicit rebuild owns a notice.
        bool initialization = false;
    };

    struct NavigationRecord {
        Identity previous = 0, current = 0;
        DefinitionId destroyed_definition = 0;
    };

    // This settlement marker is projected only after exact before/final membership.
    struct RetirementRecord {
        Identity item = 0, successor = 0;
        DefinitionId definition = 0;
        BoardLocation location;
        bool visible = true;
    };

    using Receipt = std::variant<
        std::monostate,
        PlacementRecord,
        CreationRecord,
        RemovalRecord,
        CounterRecord,
        MovementRecord,
        SwapRecord,
        InteractionRecord,
        ConsumptionRecord,
        WorkRecord,
        ResetRecord,
        NavigationRecord,
        RetirementRecord>;
} // namespace serakki
