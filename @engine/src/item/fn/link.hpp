#pragma once

#include "slot/schema/slot.hpp"

namespace serakki::item {

    struct Items;

    /*
     * Links a live Item between its checkpoint neighbors. Use kNoSlot at
     * either boundary. Undo supplies the neighbors captured at retirement.
     */
    void link(Items &items, slot::Slot item_slot, slot::Slot previous_slot, slot::Slot next_slot);

    /* Detaches an Item from checkpoint traversal before its slot becomes vacant. */
    void unlink(Items &items, slot::Slot item_slot);

} // namespace serakki::item
