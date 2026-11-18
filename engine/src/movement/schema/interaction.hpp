#pragma once

#include "catalog/service/catalog.hpp"
#include "receipt/schema/receipt.hpp"

#include <cstdint>
#include <optional>
#include <variant>

namespace serakki {
    struct ReceiveCommand {
        Identity source = 0, source_revision = 0, target = 0, target_revision = 0;
    };

    // Before/after values are independently owned arena captures through encoding.
    struct ReceiveResult {
        InteractionRecord event;
        std::uint32_t source_before = 0, target_before = 0;
        std::optional<std::uint32_t> source_after, target_after;
    };

    struct SemanticDropSource {
        Identity id = 0;
        DefinitionId definition = 0;
        BoardLocation location;
    };

    struct ExactDropSource {
        Identity id = 0, revision = 0;
        BoardLocation location;
    };

    struct SemanticDropOccupant {
        Identity id = 0;
        DefinitionId definition = 0;
    };

    struct ExactDropOccupant {
        Identity id = 0, revision = 0;
    };

    struct SemanticDropCommand {
        Identity hold = 0;
        SemanticDropSource source;
        BoardLocation target;
        std::optional<SemanticDropOccupant> occupant;
    };

    struct ExactDropCommand {
        Identity hold = 0;
        ExactDropSource source;
        BoardLocation target;
        std::optional<ExactDropOccupant> occupant;
    };

    using DropCommand = std::variant<SemanticDropCommand, ExactDropCommand>;

    struct MovedActor {
        Identity id = 0, revision = 0;
        BoardLocation previous, location;
    };

    struct CurrentActor {
        Identity id = 0;
        DefinitionId definition = 0;
        Identity revision = 0;
        BoardLocation location;
    };

    struct InteractedActor {
        Identity id = 0, previous_revision = 0;
        BoardLocation previous;
        std::optional<CurrentActor> current;
    };

    struct InteractedTarget {
        InteractedActor actor;
        DefinitionId definition = 0;
    };

    // Stable SKB2 codes shared by target previews and completed drop results.
    enum class DropKind : std::uint8_t { move = 1, swap = 2, interaction = 3, ignored = 4, reject = 5 };

    struct DropMoved {
        MovedActor actor;
    };

    struct DropSwapped {
        MovedActor source, target;
    };

    struct DropInteracted {
        DefinitionId rule = 0;
        ContactOn on = ContactOn::apply;
        InteractedActor source;
        InteractedTarget target;
    };

    struct DropIgnored {
        Identity id = 0;
        BoardLocation location;
    };
    // Stable SKB2 result codes. The Worker names them at the public drop boundary.
    enum class DropRejectedReason : std::uint8_t {
        occupied = 1,
        blocked = 2,
        stale_source = 3,
        stale_target = 4,
        invalid_target = 5
    };

    struct DropRejected {
        DropRejectedReason reason = DropRejectedReason::blocked;
        Identity id = 0, target = 0;
    };

    using DropResult =
        std::variant<DropMoved, DropSwapped, DropInteracted, DropIgnored, DropRejected>;
} // namespace serakki
