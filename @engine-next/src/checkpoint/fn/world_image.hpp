#pragma once

#include "checkpoint/schema/checkpoint.hpp"
#include "world/service/world_read.hpp"

namespace serakki::inline next {
    // Writes an admitted checkpoint state into an empty World; rows keep the state's order.
    void import_state(World &world, const State &state);
    // Writes the persisted state of a World; exact snapshots include transient holds.
    void export_state(const World &world, State &state, bool exact);
    // One Item as the state shows it now, its timers counted from its own instant.
    [[nodiscard]] StateItem capture_item(const WorldRead &read, std::uint32_t row, bool exact);
} // namespace serakki::inline next
