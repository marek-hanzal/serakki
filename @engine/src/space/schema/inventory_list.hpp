#pragma once

#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::space {

/*
 * Ends of one Item's ordered list of initialized Inventories. The
 * corresponding links live on the Space rows.
 */
struct InventoryList {
    slot::Slot head = neon::kNoSlot;
    slot::Slot tail = neon::kNoSlot;
};

}
