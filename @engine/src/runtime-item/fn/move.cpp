#include "runtime/service/runtime.hpp"
#include "board-index/fn/edit.hpp"

#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "location/schema/coordinate.hpp"
#include "item/schema/items.hpp"
#include "space/schema/spaces.hpp"
#include "runtime-undo/schema/entry.hpp"
#include "runtime-undo/schema/journal.hpp"
#include "runtime-undo/schema/move_snapshot.hpp"
#include "runtime-undo/schema/operation.hpp"
#include "runtime-undo/schema/snapshot_index.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <cstdint>
#include <stdexcept>
#include <vector>

namespace serakki::runtime {

using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;

void Runtime::relocate_item(
    Slot item_slot,
    Slot new_space_slot,
    serakki::location::Coordinate x,
    serakki::location::Coordinate y,
    bool bump_revision
) {
    const Slot old_space = items_.space_slots[item_slot];
    const auto old_location = items_.locations[item_slot];

    if (old_space == new_space_slot && old_location.x <= UINT32_MAX && old_location.y <= UINT32_MAX &&
        x <= UINT32_MAX && y <= UINT32_MAX) {
        const Identity next_rev = bump_revision ? next_identity() : 0;
        if (journal_.transaction_depth > 0 && !journal_.applying) {
            undo::Entry entry{};
            entry.op = undo::Operation::move_same_space;
            entry.flags = bump_revision ? 1U : 0U;
            entry.slot = item_slot;
            entry.p.move_same.rev = items_.revisions[item_slot];
            entry.p.move_same.x = static_cast<std::uint32_t>(old_location.x);
            entry.p.move_same.y = static_cast<std::uint32_t>(old_location.y);
            journal_.entries.push_back(entry);
        }
        serakki::board::index::erase(spaces_, items_, config_.spaces, item_slot);
        items_.locations[item_slot].x = x;
        items_.locations[item_slot].y = y;
        serakki::board::index::insert(spaces_, items_, config_.spaces, item_slot);
        if (bump_revision) items_.revisions[item_slot] = next_rev;
        dirty_ = true;
        return;
    }

    const Slot old_previous = items_.previous_in_space[item_slot];
    const Slot old_next = items_.next_in_space[item_slot];
    if (journal_.transaction_depth > 0 && !journal_.applying) {
        const auto snapshot_index = static_cast<undo::SnapshotIndex>(journal_.moves.size());
        journal_.moves.push_back({old_space, old_previous, old_next, old_location.x, old_location.y});
        undo::Entry entry{};
        entry.op = undo::Operation::move_cross_space;
        entry.slot = item_slot;
        entry.p.snap.idx = snapshot_index;
        journal_.entries.push_back(entry);
    }

    serakki::board::index::erase(spaces_, items_, config_.spaces, item_slot);
    if (old_space != new_space_slot) {
        dec_pop_counts(old_space, items_.definitions[item_slot]);
        detach_item_from_space_lists(item_slot);
        items_.space_slots[item_slot] = new_space_slot;
        items_.locations[item_slot].space = spaces_.rows[new_space_slot].id;
        /* The destination Space follows World insertion order. */
        const std::uint64_t order_key = items_.order_keys[item_slot];
        const Slot tail = spaces_.rows[new_space_slot].item_tail;
        Slot next = kNoSlot;
        Slot prev = tail;
        if (tail != kNoSlot && items_.order_keys[tail] > order_key) {
            next = spaces_.rows[new_space_slot].item_head;
            while (next != kNoSlot && items_.order_keys[next] < order_key) next = items_.next_in_space[next];
            prev = (next == kNoSlot) ? tail : items_.previous_in_space[next];
        }
        attach_item_to_space_lists(item_slot, new_space_slot, prev, next);
        inc_pop_counts(new_space_slot, items_.definitions[item_slot]);
    }
    items_.locations[item_slot].x = x;
    items_.locations[item_slot].y = y;
    serakki::board::index::insert(spaces_, items_, config_.spaces, item_slot);
    if (bump_revision) (void)revise_item(item_slot);
    dirty_ = true;
}

void Runtime::swap_items(Slot first_slot, Slot second_slot) {
    if (first_slot == second_slot || items_.space_slots[first_slot] != items_.space_slots[second_slot])
        throw std::logic_error("Swap requires two distinct Items in the same Board.");
    const Identity first_revision = next_identity();
    const Identity second_revision = next_identity();
    log_entry({
        .op = undo::Operation::item_swap,
        .slot = first_slot,
        .p = {second_slot, items_.revisions[first_slot], items_.revisions[second_slot]},
    });
    serakki::board::index::swap(spaces_, items_, config_.spaces, first_slot, second_slot);
    items_.revisions[first_slot] = first_revision;
    items_.revisions[second_slot] = second_revision;
    dirty_ = true;
}

}
