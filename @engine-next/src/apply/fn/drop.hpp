#pragma once

#include "apply/fn/interact.hpp"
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

    // How a drop resolves against the World before anything is written: the
    // drop kind, the rejection reason, the source and target rows and the
    // contact rule of an interaction.
    struct DropClass {
        enum class Kind : std::uint8_t { move = 1, swap = 2, interaction = 3, ignored = 4, reject = 5 };
        Kind kind = Kind::reject;
        RejectReason reason = RejectReason::stale_source;
        std::uint32_t source = no_row, target = no_row;
        Location previous;
        std::optional<ContactRule> rule;
    };

    // Classifies a drop in the reference order. A carried hold is borrowed: the
    // source must still hold it, and only another hold blocks the source. A
    // faulty contact rule header met on the way faults.
    [[nodiscard]] std::expected<DropClass, Failure> classify_drop(const WorldRead &read, const DropRequest &request,
                                                                Identity carried);

    // Releases the carried hold, then classifies the drop against the World
    // in the reference order and moves, swaps or interacts. A refused
    // interaction rolls back and rejects as blocked; a missing Item met inside
    // it rejects as a stale source or target and commits.
    [[nodiscard]] std::expected<DropResult, Failure> drop(ApplyContext &context, const DropRequest &request);
} // namespace serakki::inline next
