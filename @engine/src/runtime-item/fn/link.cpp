#include "runtime/service/runtime.hpp"

#include "kernel/types.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <vector>

namespace serakki::runtime {

using neon::kNoSlot;
using serakki::slot::Slot;

void item::Items::link_order(Slot item_slot, Slot previous_slot, Slot next_slot) {
    previous_in_order[item_slot] = previous_slot;
    next_in_order[item_slot] = next_slot;
    if (previous_slot == kNoSlot)
        head = item_slot;
    else
        next_in_order[previous_slot] = item_slot;
    if (next_slot == kNoSlot)
        tail = item_slot;
    else
        previous_in_order[next_slot] = item_slot;
}

void item::Items::unlink_order(Slot item_slot) {
    const Slot previous_slot = previous_in_order[item_slot];
    const Slot next_slot = next_in_order[item_slot];
    if (previous_slot == kNoSlot)
        head = next_slot;
    else
        next_in_order[previous_slot] = next_slot;
    if (next_slot == kNoSlot)
        tail = previous_slot;
    else
        previous_in_order[next_slot] = previous_slot;
    previous_in_order[item_slot] = kNoSlot;
    next_in_order[item_slot] = kNoSlot;
}

void Runtime::attach_item_to_space_lists(Slot item_slot, Slot space_slot, Slot previous, Slot next) {
    auto &sp = spaces_.rows[space_slot];
    items_.previous_in_space[item_slot] = previous;
    items_.next_in_space[item_slot] = next;
    if (previous == kNoSlot)
        sp.item_head = item_slot;
    else
        items_.next_in_space[previous] = item_slot;
    if (next == kNoSlot)
        sp.item_tail = item_slot;
    else
        items_.previous_in_space[next] = item_slot;
    ++sp.item_count;
}

void Runtime::detach_item_from_space_lists(Slot item_slot) {
    const Slot space_slot = items_.space_slots[item_slot];
    if (space_slot == kNoSlot) return;
    auto &sp = spaces_.rows[space_slot];
    const Slot previous = items_.previous_in_space[item_slot];
    const Slot next = items_.next_in_space[item_slot];
    if (previous == kNoSlot)
        sp.item_head = next;
    else
        items_.next_in_space[previous] = next;
    if (next == kNoSlot)
        sp.item_tail = previous;
    else
        items_.previous_in_space[next] = previous;
    items_.previous_in_space[item_slot] = kNoSlot;
    items_.next_in_space[item_slot] = kNoSlot;
    --sp.item_count;
}

}
