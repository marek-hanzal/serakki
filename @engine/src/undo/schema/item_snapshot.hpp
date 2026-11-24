#pragma once

#include "board-location/schema/location.hpp"
#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "item-handle/schema/generation.hpp"
#include "item-runtime/schema/counters.hpp"
#include "item-runtime/schema/deadlines.hpp"
#include "item/schema/order_key.hpp"
#include "slot/schema/slot.hpp"
#include "vector/schema/vector.hpp"

namespace serakki::undo {

    /*
     * Values and list neighbors needed to put a removed Item back into its slot.
     * The Item's Job, if any, has a separate entry. Reattaching the Item
     * reconstructs its Board occupancy and population counts.
     */
    struct ItemSnapshot {
        serakki::slot::Slot slot = slot::kNoSlot;
        serakki::identity::Identity id = 0;
        serakki::item::handle::Generation generation = 0;
        serakki::identity::Identity revision = 0;
        definition::Index definition_index = definition::kNoIndex;
        serakki::board::location::Location location{};
        serakki::slot::Slot space_slot = slot::kNoSlot;
        serakki::identity::Identity hold = 0;
        serakki::item::OrderKey order_key = 0;
        serakki::slot::Slot world_prev = slot::kNoSlot;
        serakki::slot::Slot world_next = slot::kNoSlot;
        serakki::slot::Slot space_prev = slot::kNoSlot;
        serakki::slot::Slot space_next = slot::kNoSlot;
        bool has_counters_field = false;
        serakki::item::runtime::Counters counters;
        bool has_schedule = false;
        serakki::item::runtime::Deadlines timer_deadlines;
    };

} // namespace serakki::undo
