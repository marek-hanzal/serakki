#pragma once

#include "board-location/schema/location.hpp"
#include "definition/schema/index.hpp"
#include "flat-map/schema/map.hpp"
#include "identity/schema/identity.hpp"
#include "item-handle/schema/generation.hpp"
#include "item-runtime/schema/counter_mask.hpp"
#include "item-runtime/schema/counters.hpp"
#include "item-runtime/schema/deadlines.hpp"
#include "item/schema/order_key.hpp"
#include "slot/schema/live_count.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"

#include <cstdint>
#include <vector>

namespace serakki::item {

    /*
     * Live Item columns. Every column shares the same slot index so a read
     * touches only the values it needs. Identity zero marks a vacant slot.
     */
    struct Items {
        /*
         * IDs identify instances. Revisions detect stale exact Item references.
         * Generations qualify deferred work across slot reuse.
         */
        std::vector<identity::Identity> ids;
        std::vector<handle::Generation> generations;
        std::vector<identity::Identity> revisions;

        /* Indices into the Item catalog, exact Board locations and cached Space slots. */
        std::vector<definition::Index> definitions;
        std::vector<board::location::Location> locations;
        slot::SlotVector space_slots;

        /* Active gesture holds and Production Jobs attached to their owner slots. */
        std::vector<identity::Identity> holds;
        slot::SlotVector job_slots;

        /* The checkpoint and per-Space lists retain Item order across rollback. */
        std::vector<OrderKey> order_keys;
        slot::SlotVector previous_in_order;
        slot::SlotVector next_in_order;
        slot::SlotVector previous_in_space;
        slot::SlotVector next_in_space;

        /*
         * Counter masks serve Condition checks. has_counters preserves a saved
         * empty Counter field separately from an absent field.
         */
        std::vector<runtime::CounterMask> counter_masks;
        std::vector<std::uint8_t> has_counters;
        std::vector<runtime::Counters> counter_entries;

        /*
         * Live Interval deadlines and the flag for a pending wheel repair during undo.
         * An empty deadline list means this slot has no schedule.
         */
        std::vector<std::uint8_t> timer_dirty;
        std::vector<runtime::Deadlines> deadlines;

        /* Journaled retirements release their slots at the outer boundary. */
        slot::SlotVector free_slots;
        slot::SlotVector deferred_free;

        /* Live Item traversal endpoints, count and identity lookup. */
        slot::Slot head = slot::kNoSlot;
        slot::Slot tail = slot::kNoSlot;
        serakki::slot::LiveCount live_count = 0;
        serakki::flat_map::Map<identity::Identity, slot::Slot> by_id;
    };

} // namespace serakki::item
