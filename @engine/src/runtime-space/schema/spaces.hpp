#pragma once

#include "identity/schema/identity.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "runtime-space/schema/inventory_list.hpp"
#include "runtime/schema/live_count.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <vector>

namespace serakki::runtime::space {

/*
 * Space slots and the indexes that find them by identity, address or owner.
 * The linked lists define checkpoint order. Freed slots stay deferred while
 * the current command can still restore a Space to its original slot.
 */
struct Spaces {
    std::vector<serakki::space::runtime::SpaceRuntime> rows;
    serakki::slot::SlotVector free_slots;
    serakki::slot::SlotVector deferred_free;
    serakki::slot::Slot head = neon::kNoSlot;
    serakki::slot::Slot tail = neon::kNoSlot;
    LiveCount count = 0;

    /* Overrides in checkpoint order and transitions still blending. */
    serakki::slot::Slot atmosphere_head = neon::kNoSlot;
    serakki::slot::Slot atmosphere_tail = neon::kNoSlot;
    serakki::slot::Slot numeric_atmosphere_tail = neon::kNoSlot;
    serakki::slot::Slot transition_head = neon::kNoSlot;
    serakki::slot::Slot transition_tail = neon::kNoSlot;

    neon::FlatMap<serakki::identity::Identity, serakki::slot::Slot> by_id;
    neon::SpaceAddrMap by_address;
    neon::FlatMap<serakki::identity::Identity, InventoryList> by_owner;
};

}
