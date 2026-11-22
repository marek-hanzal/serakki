#pragma once

#include "board-location/schema/location.hpp"
#include "identity/schema/identity.hpp"
#include "item-handle/schema/generation.hpp"
#include "item-runtime/schema/counter_mask.hpp"
#include "item-runtime/schema/counters.hpp"
#include "item-runtime/schema/deadlines.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/order_key.hpp"
#include "runtime/schema/live_count.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"

#include <cstdint>
#include <vector>

namespace serakki::runtime::item {

/*
 * Live Item columns. Every column shares the same slot index so reads can
 * touch just the values they need. Identity zero marks a vacant slot.
 */
struct Items {
    std::vector<serakki::identity::Identity> ids;
    std::vector<serakki::item::handle::Generation> generations;
    std::vector<serakki::identity::Identity> revisions;
    std::vector<neon::DefIdx> definitions;
    std::vector<serakki::board::location::Location> locations;
    serakki::slot::SlotVector space_slots;
    std::vector<serakki::identity::Identity> holds;
    serakki::slot::SlotVector job_slots;

    /* Insertion order and linked traversal globally and within each Space. */
    std::vector<OrderKey> order_keys;
    serakki::slot::SlotVector previous;
    serakki::slot::SlotVector next;
    serakki::slot::SlotVector previous_in_space;
    serakki::slot::SlotVector next_in_space;

    /* Counter and schedule flags preserve whether each saved field exists. */
    std::vector<serakki::item::runtime::CounterMask> counter_masks;
    std::vector<std::uint8_t> has_counters;
    std::vector<serakki::item::runtime::Counters> counters;
    std::vector<std::uint8_t> has_schedule;
    std::vector<std::uint8_t> timer_dirty;
    std::vector<serakki::item::runtime::Deadlines> deadlines;

    /* Journaled retirements release their slots at the outer boundary. */
    serakki::slot::SlotVector free_slots;
    serakki::slot::SlotVector deferred_free;
    serakki::slot::Slot head = neon::kNoSlot;
    serakki::slot::Slot tail = neon::kNoSlot;
    LiveCount count = 0;
    neon::FlatMap<serakki::identity::Identity, serakki::slot::Slot> by_id;
};

}
