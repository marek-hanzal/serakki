#pragma once

#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::runtime::space {

/*
 * Ends of one Item's linked list of initialized Inventories. Each link is
 * stored on the Space slot and preserves World traversal order.
 */
struct InventoryList {
    serakki::slot::Slot head = neon::kNoSlot;
    serakki::slot::Slot tail = neon::kNoSlot;
};

}
