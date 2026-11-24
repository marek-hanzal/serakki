#pragma once

#include "flat-map/schema/map.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/live_count.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"
#include "space-address/schema/index.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/inventory_list.hpp"

#include <vector>

namespace serakki::space {

    /*
     * Live Space slots and the indexes that locate them by identity, address
     * and owner. Slots can survive a reset or be restored by the undo journal.
     */
    struct Spaces {
        /* Slot-indexed rows, including retired rows that can be reused. */
        std::vector<runtime::SpaceRuntime> rows;

        /* Available slots and retired slots held until the outer transaction settles. */
        slot::SlotVector free_slots;
        slot::SlotVector deferred_free;

        /* Traversal endpoints and count of the live Spaces written to checkpoints. */
        slot::Slot head = slot::kNoSlot;
        slot::Slot tail = slot::kNoSlot;
        serakki::slot::LiveCount live_count = 0;

        /*
         * Override order follows Game's map keys. IDs below UINT32_MAX are
         * ascending, then the other IDs follow insertion order.
         */
        slot::Slot atmosphere_head = slot::kNoSlot;
        slot::Slot atmosphere_tail = slot::kNoSlot;
        slot::Slot numeric_atmosphere_tail = slot::kNoSlot;

        /* Endpoints of the list of overrides still blending on the next Tick. */
        slot::Slot transition_head = slot::kNoSlot;
        slot::Slot transition_tail = slot::kNoSlot;

        /* Looks up an initialized Space by its issued identity. */
        serakki::flat_map::Map<identity::Identity, slot::Slot> by_id;

        /* Uses owner and creating definition as the address, including after reset. */
        address::Index by_address;

        /* Gives each Item its ordered list of initialized Inventories. */
        serakki::flat_map::Map<identity::Identity, InventoryList> by_owner;
    };

} // namespace serakki::space
