#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "item-handle/schema/generation.hpp"
#include "item-runtime/schema/counters.hpp"
#include "item-runtime/schema/deadlines.hpp"
#include "kernel/small_vec.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/order_key.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::runtime::undo {

/*
 * Values and list neighbors needed to put a removed Item back into its slot.
 * The Item's Job, if any, has a separate entry. Reattaching the Item
 * reconstructs its Board occupancy and population counts.
 */
struct ItemSnapshot {
    serakki::slot::Slot slot = neon::kNoSlot;
    serakki::identity::Identity id = 0;
    serakki::item::handle::Generation generation = 0;
    serakki::identity::Identity revision = 0;
    neon::DefIdx definition_index = neon::kNoDef;
    serakki::board::location::Location location{};
    serakki::slot::Slot space_slot = neon::kNoSlot;
    serakki::identity::Identity hold = 0;
    serakki::runtime::item::OrderKey order_key = 0;
    serakki::slot::Slot world_prev = neon::kNoSlot;
    serakki::slot::Slot world_next = neon::kNoSlot;
    serakki::slot::Slot space_prev = neon::kNoSlot;
    serakki::slot::Slot space_next = neon::kNoSlot;
    bool has_counters_field = false;
    serakki::item::runtime::Counters counters;
    bool has_schedule = false;
    serakki::item::runtime::Deadlines timer_deadlines;
};

}
