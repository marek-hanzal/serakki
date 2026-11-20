#pragma once

#include "apply/schema/applied.hpp"
#include "plan/schema/selected_plan.hpp"

#include <optional>
#include <vector>

namespace serakki::inline next {
    // A placement's search anchor and the Space instance it created, if any.
    struct Placement {
        Location anchor;
        Identity initialized = 0;
        Uid initialized_uid = 0;
        std::optional<Failure> refusal;
    };

    // Resolves a drop destination to its anchor, creating a destination Space when
    // it names one: an explicit position searches from its cell, a parent from
    // the owner Item's cell, any other Space from its centre, and no destination
    // from the plan's anchor.
    [[nodiscard]] std::expected<Placement, Failure> resolve_destination(ApplyContext &context,
                                                                        const Destination &destination,
                                                                        const std::optional<config::PositionTarget> &target,
                                                                        const Location &anchor,
                                                                        config::Placement placement);

    // Chooses `count` free enabled cells of the anchor's Board, ignoring `except`:
    // the nearest by Manhattan rank, or each from a drawn Board cell. A Board
    // without enough free cells refuses before any draw.
    [[nodiscard]] std::optional<Failure> choose_cells(ApplyContext &context, const Location &anchor, std::uint64_t count,
                                                      config::Placement placement, std::uint32_t except,
                                                      std::vector<Position> &cells);
} // namespace serakki::inline next
