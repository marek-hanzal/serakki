#pragma once

#include "board-location/schema/location.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "identity/schema/identity.hpp"
#include "item-handle/schema/generation.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "item-runtime/schema/counter_mask.hpp"
#include "item-runtime/schema/counters.hpp"
#include "item-runtime/schema/deadlines.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/order_key.hpp"
#include "runtime/schema/live_count.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_count.hpp"
#include "slot/schema/slot_vector.hpp"

#include <cstdint>
#include <span>
#include <vector>

namespace serakki::runtime {
class Runtime;
}

namespace serakki::runtime::item {

/*
 * Live Item columns. Every column shares the same slot index so reads can
 * touch just the values they need. Identity zero marks a vacant slot.
 * The order list preserves checkpoint order across slot reuse and rollback.
 */
struct Items {
    [[nodiscard]] LiveCount count() const noexcept;
    [[nodiscard]] serakki::slot::Slot first() const noexcept;
    [[nodiscard]] serakki::slot::Slot next(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot find(serakki::identity::Identity item_id) const noexcept;
    [[nodiscard]] serakki::item::handle::ItemHandle handle_of(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] bool live(serakki::item::handle::ItemHandle handle) const noexcept;

    [[nodiscard]] serakki::identity::Identity id(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::identity::Identity revision(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] neon::DefIdx definition_index(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::board::location::Location location(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot space_slot(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::identity::Identity hold(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot job_slot(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] OrderKey order_key(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] serakki::item::runtime::CounterMask counter_mask(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] bool has_counters_field(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] std::span<const serakki::counter::runtime::CounterRuntime>
    counters(serakki::slot::Slot item_slot) const noexcept;
    [[nodiscard]] bool has_schedule(serakki::slot::Slot item_slot) const noexcept;

    /*
     * Includes vacant slots so index inspection can check the full storage.
     */
    [[nodiscard]] serakki::slot::SlotCount slot_count() const noexcept;

  private:
    friend class serakki::runtime::Runtime;

    void link_order(serakki::slot::Slot item_slot, serakki::slot::Slot previous_slot, serakki::slot::Slot next_slot);
    void unlink_order(serakki::slot::Slot item_slot);

    std::vector<serakki::identity::Identity> ids;
    std::vector<serakki::item::handle::Generation> generations;
    std::vector<serakki::identity::Identity> revisions;
    std::vector<neon::DefIdx> definitions;
    std::vector<serakki::board::location::Location> locations;
    serakki::slot::SlotVector space_slots;
    std::vector<serakki::identity::Identity> holds;
    serakki::slot::SlotVector job_slots;

    /* Insertion order and links in the checkpoint and per-Space lists. */
    std::vector<OrderKey> order_keys;
    serakki::slot::SlotVector previous_in_order;
    serakki::slot::SlotVector next_in_order;
    serakki::slot::SlotVector previous_in_space;
    serakki::slot::SlotVector next_in_space;

    /* Counter and schedule flags preserve whether each saved field exists. */
    std::vector<serakki::item::runtime::CounterMask> counter_masks;
    std::vector<std::uint8_t> has_counters;
    std::vector<serakki::item::runtime::Counters> counter_entries;
    std::vector<std::uint8_t> schedule_present;
    std::vector<std::uint8_t> timer_dirty;
    std::vector<serakki::item::runtime::Deadlines> deadlines;

    /* Journaled retirements release their slots at the outer boundary. */
    serakki::slot::SlotVector free_slots;
    serakki::slot::SlotVector deferred_free;
    serakki::slot::Slot head = neon::kNoSlot;
    serakki::slot::Slot tail = neon::kNoSlot;
    LiveCount live_count = 0;
    neon::FlatMap<serakki::identity::Identity, serakki::slot::Slot> by_id;
};

}
