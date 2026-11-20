#pragma once

#include "apply/fn/reference.hpp"
#include "apply/schema/applied.hpp"
#include "apply/schema/drop_result.hpp"

#include <optional>

namespace serakki::inline next {
    // A player's drop of a source Item onto a target cell, as the player saw
    // both, possibly carrying the hold of the interaction that lifted it. An
    // exact drop names revisions; any other names definitions.
    struct DropRequest {
        Identity hold = 0;
        ItemReference source;
        Location target;
        std::optional<ItemReference> occupant;
    };

    // Releases the carried hold, then classifies the drop against the World
    // in the reference order and moves, swaps or interacts. A refused
    // interaction rolls back and rejects as blocked; a missing Item met inside
    // it rejects as a stale source or target and commits.
    [[nodiscard]] std::expected<DropResult, Failure> drop(ApplyContext &context, const DropRequest &request);
} // namespace serakki::inline next
