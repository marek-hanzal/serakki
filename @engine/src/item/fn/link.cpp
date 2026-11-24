#include "item/fn/link.hpp"

#include "item/schema/items.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::item {

    using serakki::slot::kNoSlot;
    using slot::Slot;

    void link(Items &items, Slot item_slot, Slot previous_slot, Slot next_slot) {
        items.previous_in_order[item_slot] = previous_slot;
        items.next_in_order[item_slot] = next_slot;
        if (previous_slot == kNoSlot) {
            items.head = item_slot;
        } else {
            items.next_in_order[previous_slot] = item_slot;
        }
        if (next_slot == kNoSlot) {
            items.tail = item_slot;
        } else {
            items.previous_in_order[next_slot] = item_slot;
        }
    }

    void unlink(Items &items, Slot item_slot) {
        const Slot previous_slot = items.previous_in_order[item_slot];
        const Slot next_slot = items.next_in_order[item_slot];
        if (previous_slot == kNoSlot) {
            items.head = next_slot;
        } else {
            items.next_in_order[previous_slot] = next_slot;
        }
        if (next_slot == kNoSlot) {
            items.tail = previous_slot;
        } else {
            items.previous_in_order[next_slot] = previous_slot;
        }
        items.previous_in_order[item_slot] = kNoSlot;
        items.next_in_order[item_slot] = kNoSlot;
    }

} // namespace serakki::item
