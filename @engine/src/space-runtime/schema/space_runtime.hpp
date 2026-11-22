#pragma once

#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "uid/schema/uid.hpp"
#include <array>
#include <cstdint>
#include <vector>

namespace serakki::space::runtime {

/*
 * The live Board or Inventory occupying a Space slot. The creating
 * definition and owner address it even after a reset selects a different
 * active layout. The slot persists while temporarily absent during undo.
 */
struct SpaceRuntime {
    serakki::identity::Identity id = 0;
    serakki::identity::Identity owner_id = 0;
    serakki::uid::Uid creating_def = 0;
    neon::DefIdx active_def = neon::kNoDef;
    bool alive = false;

    /* World traversal order and this owner's Inventory order. */
    serakki::slot::Slot prev_space = neon::kNoSlot;
    serakki::slot::Slot next_space = neon::kNoSlot;
    serakki::slot::Slot owner_prev = neon::kNoSlot;
    serakki::slot::Slot owner_next = neon::kNoSlot;

    /* Items on this Board in their Space traversal order. */
    serakki::slot::Slot item_head = neon::kNoSlot;
    serakki::slot::Slot item_tail = neon::kNoSlot;
    std::uint32_t item_count = 0;

    /*
     * The grid indexes occupied cells both by slot and by Item definition.
     * Row bits skip empty cells in neighborhood queries. Empty count covers
     * enabled cells only, so placement can skip Boards with no room.
     */
    std::uint8_t width = 0;
    std::uint8_t height = 0;
    std::array<std::uint64_t, 64> occupied_rows{};
    serakki::slot::SlotVector cells;
    std::vector<neon::DefIdx> cell_defs;
    std::uint32_t empty_count = 0;

    /* Local totals indexed by compiled Item and Group definitions. */
    std::vector<std::uint32_t> count_by_item;
    std::vector<std::uint32_t> count_by_group;

    /* Checkpoint traversal and the active transition worklist. */
    AtmosphereOverride atmosphere{};
    serakki::slot::Slot atmosphere_prev = neon::kNoSlot;
    serakki::slot::Slot atmosphere_next = neon::kNoSlot;
    serakki::slot::Slot transition_prev = neon::kNoSlot;
    serakki::slot::Slot transition_next = neon::kNoSlot;
};

}
