#pragma once

#include "apply/fn/reference.hpp"
#include "apply/schema/applied.hpp"
#include "checkpoint/schema/checkpoint.hpp"

#include <optional>

namespace serakki::inline next {
    // Spawns one Item on a Board in Cheat mode: on the free cell nearest to the
    // given cell, or to the current Board's centre, by Manhattan distance, then
    // row, then column. It reports no event.
    [[nodiscard]] std::expected<StateItem, Failure> spawn_item(ApplyContext &context, Uid item,
                                                               const std::optional<Location> &origin, bool cheats);

    // Removes an Item tree in Cheat mode: its disappearance, the root's own Job
    // abort and every removal. Returns the root as it was.
    [[nodiscard]] std::expected<StateItem, Failure> remove_item(ApplyContext &context, const ItemReference &reference,
                                                                bool cheats);
} // namespace serakki::inline next
