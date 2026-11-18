#pragma once

#include "condition/schema/condition_result.hpp"
#include "game_error/error/failure.hpp"
#include "session/schema/identity.hpp"

#include <expected>
#include <variant>

namespace serakki {
    struct HeldOutcome {
        Identity item = 0;
    };

    struct OrderOutcome {
        DefinitionId recipe = 0;
    };
    enum class MoveReason : std::uint8_t { no_route, no_interaction };

    struct MoveOutcome {
        MoveReason reason = MoveReason::no_route;
    };

    struct FullOutcome {};

    struct SpaceOutcome {
        Identity space = 0;
        DefinitionId definition = 0;
    };
    enum class DestinationReason : std::uint8_t {
        missing_owner,
        missing_previous,
        self_inventory,
        full
    };

    struct DestinationOutcome {
        DestinationReason reason = DestinationReason::missing_owner;
    };

    struct InteractionOutcome {
        DefinitionId rule = 0;
        bool receiver = false;
        Identity changed_item = 0;
        ConditionResult condition;
    };

    using OutcomeReason = std::variant<
        HeldOutcome,
        OrderOutcome,
        MoveOutcome,
        FullOutcome,
        SpaceOutcome,
        DestinationOutcome,
        InteractionOutcome>;

    struct OutcomeRefusal {
        OutcomeReason reason;
        const char *message;
    };

    using OutcomeStatus = std::expected<void, OutcomeRefusal>;
    [[nodiscard]] Failure outcome_error(const OutcomeRefusal &refusal);
} // namespace serakki
