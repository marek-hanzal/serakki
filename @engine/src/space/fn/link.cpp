#include "space/fn/link.hpp"

#include "identity/schema/identity.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/inventory_list.hpp"
#include "space/schema/spaces.hpp"

#include <vector>

namespace serakki::space {

using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;

void link(Spaces &spaces, Slot space_slot, Slot previous_slot, Slot next_slot) {
    spaces.rows[space_slot].prev_space = previous_slot;
    spaces.rows[space_slot].next_space = next_slot;
    if (previous_slot == kNoSlot)
        spaces.head = space_slot;
    else
        spaces.rows[previous_slot].next_space = space_slot;
    if (next_slot == kNoSlot)
        spaces.tail = space_slot;
    else
        spaces.rows[next_slot].prev_space = space_slot;
}

void unlink(Spaces &spaces, Slot space_slot) {
    const Slot previous_slot = spaces.rows[space_slot].prev_space;
    const Slot next_slot = spaces.rows[space_slot].next_space;
    if (previous_slot == kNoSlot)
        spaces.head = next_slot;
    else
        spaces.rows[previous_slot].next_space = next_slot;
    if (next_slot == kNoSlot)
        spaces.tail = previous_slot;
    else
        spaces.rows[next_slot].prev_space = previous_slot;
    spaces.rows[space_slot].prev_space = kNoSlot;
    spaces.rows[space_slot].next_space = kNoSlot;
}

void link_owned(Spaces &spaces, Slot space_slot, Slot previous_slot, Slot next_slot) {
    const Identity owner = spaces.rows[space_slot].owner_id;
    if (owner == 0) return;
    spaces.rows[space_slot].owner_prev = previous_slot;
    spaces.rows[space_slot].owner_next = next_slot;
    auto *list = spaces.by_owner.find(owner);
    if (!list) {
        spaces.by_owner.insert_or_assign(owner, InventoryList{space_slot, space_slot});
        return;
    }
    if (previous_slot == kNoSlot)
        list->head = space_slot;
    else
        spaces.rows[previous_slot].owner_next = space_slot;
    if (next_slot == kNoSlot)
        list->tail = space_slot;
    else
        spaces.rows[next_slot].owner_prev = space_slot;
}

void unlink_owned(Spaces &spaces, Slot space_slot) {
    const Identity owner = spaces.rows[space_slot].owner_id;
    if (owner == 0) return;
    const Slot previous_slot = spaces.rows[space_slot].owner_prev;
    const Slot next_slot = spaces.rows[space_slot].owner_next;
    if (auto *list = spaces.by_owner.find(owner)) {
        if (previous_slot == kNoSlot)
            list->head = next_slot;
        else
            spaces.rows[previous_slot].owner_next = next_slot;
        if (next_slot == kNoSlot)
            list->tail = previous_slot;
        else
            spaces.rows[next_slot].owner_prev = previous_slot;
        if (list->head == kNoSlot) spaces.by_owner.erase(owner);
    }
    spaces.rows[space_slot].owner_prev = kNoSlot;
    spaces.rows[space_slot].owner_next = kNoSlot;
}

}
