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

void Runtime::attach_item_to_world_list(Slot item_slot, Slot previous, Slot next) {
    items_.previous[item_slot] = previous;
    items_.next[item_slot] = next;
    if (previous == kNoSlot)
        items_.head = item_slot;
    else
        items_.next[previous] = item_slot;
    if (next == kNoSlot)
        items_.tail = item_slot;
    else
        items_.previous[next] = item_slot;
}

void Runtime::detach_item_from_world_list(Slot item_slot) {
    const Slot previous = items_.previous[item_slot];
    const Slot next = items_.next[item_slot];
    if (previous == kNoSlot)
        items_.head = next;
    else
        items_.next[previous] = next;
    if (next == kNoSlot)
        items_.tail = previous;
    else
        items_.previous[next] = previous;
    items_.previous[item_slot] = kNoSlot;
    items_.next[item_slot] = kNoSlot;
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
