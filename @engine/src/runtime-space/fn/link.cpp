#include "runtime-space/schema/spaces.hpp"

#include "identity/schema/identity.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "runtime-space/schema/inventory_list.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <vector>

namespace serakki::runtime::space {

using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;

void Spaces::link_order(Slot space_slot, Slot previous_slot, Slot next_slot) {
    rows[space_slot].prev_space = previous_slot;
    rows[space_slot].next_space = next_slot;
    if (previous_slot == kNoSlot)
        head = space_slot;
    else
        rows[previous_slot].next_space = space_slot;
    if (next_slot == kNoSlot)
        tail = space_slot;
    else
        rows[next_slot].prev_space = space_slot;
}

void Spaces::unlink_order(Slot space_slot) {
    const Slot previous_slot = rows[space_slot].prev_space;
    const Slot next_slot = rows[space_slot].next_space;
    if (previous_slot == kNoSlot)
        head = next_slot;
    else
        rows[previous_slot].next_space = next_slot;
    if (next_slot == kNoSlot)
        tail = previous_slot;
    else
        rows[next_slot].prev_space = previous_slot;
    rows[space_slot].prev_space = kNoSlot;
    rows[space_slot].next_space = kNoSlot;
}

void Spaces::link_owned(Slot space_slot, Slot previous_slot, Slot next_slot) {
    const Identity owner = rows[space_slot].owner_id;
    if (owner == 0) return;
    rows[space_slot].owner_prev = previous_slot;
    rows[space_slot].owner_next = next_slot;
    auto *list = by_owner.find(owner);
    if (!list) {
        by_owner.insert_or_assign(owner, InventoryList{space_slot, space_slot});
        return;
    }
    if (previous_slot == kNoSlot)
        list->head = space_slot;
    else
        rows[previous_slot].owner_next = space_slot;
    if (next_slot == kNoSlot)
        list->tail = space_slot;
    else
        rows[next_slot].owner_prev = space_slot;
}

void Spaces::unlink_owned(Slot space_slot) {
    const Identity owner = rows[space_slot].owner_id;
    if (owner == 0) return;
    const Slot previous_slot = rows[space_slot].owner_prev;
    const Slot next_slot = rows[space_slot].owner_next;
    if (auto *list = by_owner.find(owner)) {
        if (previous_slot == kNoSlot)
            list->head = next_slot;
        else
            rows[previous_slot].owner_next = next_slot;
        if (next_slot == kNoSlot)
            list->tail = previous_slot;
        else
            rows[next_slot].owner_prev = previous_slot;
        if (list->head == kNoSlot) by_owner.erase(owner);
    }
    rows[space_slot].owner_prev = kNoSlot;
    rows[space_slot].owner_next = kNoSlot;
}

}
