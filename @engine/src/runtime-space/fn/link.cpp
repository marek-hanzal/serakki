#include "runtime/service/runtime.hpp"

#include "identity/schema/identity.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "runtime-space/schema/inventory_list.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <vector>

namespace serakki::runtime {

using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;

void Runtime::link_space_list(Slot space_slot, Slot previous, Slot next) {
    spaces_.rows[space_slot].prev_space = previous;
    spaces_.rows[space_slot].next_space = next;
    if (previous == kNoSlot)
        spaces_.head = space_slot;
    else
        spaces_.rows[previous].next_space = space_slot;
    if (next == kNoSlot)
        spaces_.tail = space_slot;
    else
        spaces_.rows[next].prev_space = space_slot;
}

void Runtime::unlink_space_list(Slot space_slot) {
    const Slot previous = spaces_.rows[space_slot].prev_space;
    const Slot next = spaces_.rows[space_slot].next_space;
    if (previous == kNoSlot)
        spaces_.head = next;
    else
        spaces_.rows[previous].next_space = next;
    if (next == kNoSlot)
        spaces_.tail = previous;
    else
        spaces_.rows[next].prev_space = previous;
    spaces_.rows[space_slot].prev_space = kNoSlot;
    spaces_.rows[space_slot].next_space = kNoSlot;
}

void Runtime::link_owner_space(Slot space_slot, Slot previous, Slot next) {
    const Identity owner = spaces_.rows[space_slot].owner_id;
    if (owner == 0) return;
    spaces_.rows[space_slot].owner_prev = previous;
    spaces_.rows[space_slot].owner_next = next;
    auto *list = spaces_.by_owner.find(owner);
    if (!list) {
        spaces_.by_owner.insert_or_assign(owner, space::InventoryList{space_slot, space_slot});
        return;
    }
    if (previous == kNoSlot)
        list->head = space_slot;
    else
        spaces_.rows[previous].owner_next = space_slot;
    if (next == kNoSlot)
        list->tail = space_slot;
    else
        spaces_.rows[next].owner_prev = space_slot;
}

void Runtime::unlink_owner_space(Slot space_slot) {
    const Identity owner = spaces_.rows[space_slot].owner_id;
    if (owner == 0) return;
    const Slot previous = spaces_.rows[space_slot].owner_prev;
    const Slot next = spaces_.rows[space_slot].owner_next;
    if (auto *list = spaces_.by_owner.find(owner)) {
        if (previous == kNoSlot)
            list->head = next;
        else
            spaces_.rows[previous].owner_next = next;
        if (next == kNoSlot)
            list->tail = previous;
        else
            spaces_.rows[next].owner_prev = previous;
        if (list->head == kNoSlot) spaces_.by_owner.erase(owner);
    }
    spaces_.rows[space_slot].owner_prev = kNoSlot;
    spaces_.rows[space_slot].owner_next = kNoSlot;
}

}
