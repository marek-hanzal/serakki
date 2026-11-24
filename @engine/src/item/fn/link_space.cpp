#include "item/fn/link_space.hpp"

#include "item/schema/items.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/spaces.hpp"

#include <vector>

namespace serakki::item {

    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    void link_space(
        serakki::item::Items &items,
        serakki::space::Spaces &spaces,
        Slot item_slot,
        Slot space_slot,
        Slot previous,
        Slot next
    ) {
        auto &sp = spaces.rows[space_slot];
        items.previous_in_space[item_slot] = previous;
        items.next_in_space[item_slot] = next;
        if (previous == kNoSlot) {
            sp.item_head = item_slot;
        } else {
            items.next_in_space[previous] = item_slot;
        }
        if (next == kNoSlot) {
            sp.item_tail = item_slot;
        } else {
            items.previous_in_space[next] = item_slot;
        }
        ++sp.item_count;
    }

    void unlink_space(serakki::item::Items &items, serakki::space::Spaces &spaces, Slot item_slot) {
        const Slot space_slot = items.space_slots[item_slot];
        if (space_slot == kNoSlot) {
            return;
        }
        auto &sp = spaces.rows[space_slot];
        const Slot previous = items.previous_in_space[item_slot];
        const Slot next = items.next_in_space[item_slot];
        if (previous == kNoSlot) {
            sp.item_head = next;
        } else {
            items.next_in_space[previous] = next;
        }
        if (next == kNoSlot) {
            sp.item_tail = previous;
        } else {
            items.previous_in_space[next] = previous;
        }
        items.previous_in_space[item_slot] = kNoSlot;
        items.next_in_space[item_slot] = kNoSlot;
        --sp.item_count;
    }

} // namespace serakki::item
