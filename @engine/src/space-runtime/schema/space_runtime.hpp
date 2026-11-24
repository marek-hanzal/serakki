#pragma once

#include "board/schema/rows.hpp"
#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "uid/schema/uid.hpp"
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
        definition::Index active_def = definition::kNoIndex;
        bool alive = false;

        /* World traversal order and this owner's Inventory order. */
        serakki::slot::Slot prev_space = slot::kNoSlot;
        serakki::slot::Slot next_space = slot::kNoSlot;
        serakki::slot::Slot owner_prev = slot::kNoSlot;
        serakki::slot::Slot owner_next = slot::kNoSlot;

        /* Items on this Board in their Space traversal order. */
        serakki::slot::Slot item_head = slot::kNoSlot;
        serakki::slot::Slot item_tail = slot::kNoSlot;
        std::uint32_t item_count = 0;

        /*
         * The grid indexes occupied cells both by slot and by Item definition.
         * Row bits skip empty cells in neighborhood queries. Empty count covers
         * enabled cells only, so placement can skip Boards with no room.
         */
        std::uint8_t width = 0;
        std::uint8_t height = 0;
        serakki::board::Rows occupied_rows{};
        serakki::slot::SlotVector cells;
        std::vector<definition::Index> cell_defs;
        std::uint32_t empty_count = 0;

        /* Local totals indexed by compiled Item and Group definitions. */
        std::vector<std::uint32_t> count_by_item;
        std::vector<std::uint32_t> count_by_group;

        /* Checkpoint traversal and the active transition worklist. */
        AtmosphereOverride atmosphere{};
        serakki::slot::Slot atmosphere_prev = slot::kNoSlot;
        serakki::slot::Slot atmosphere_next = slot::kNoSlot;
        serakki::slot::Slot transition_prev = slot::kNoSlot;
        serakki::slot::Slot transition_next = slot::kNoSlot;
    };

} // namespace serakki::space::runtime
