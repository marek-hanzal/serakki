#include "runtime/service/runtime.hpp"

#include "board-location/schema/location.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "identity/schema/identity.hpp"
#include "item-handle/schema/item_handle.hpp"
#include "item-runtime/schema/counter_mask.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/small_vec.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-item/schema/order_key.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime/schema/live_count.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_count.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <vector>

namespace serakki::runtime {

using neon::DefIdx;
using neon::kNoSlot;
using serakki::slot::Slot;

LiveCount Runtime::item_count() const noexcept {
    return items_.count;
}

serakki::slot::Slot Runtime::first_item() const noexcept {
    return items_.head;
}

serakki::slot::Slot Runtime::next_item(serakki::slot::Slot item_slot) const noexcept {
    return items_.next[item_slot];
}

serakki::slot::Slot Runtime::first_space_item(serakki::slot::Slot space_slot) const noexcept {
    return spaces_.rows[space_slot].item_head;
}

serakki::slot::Slot Runtime::next_space_item(serakki::slot::Slot item_slot) const noexcept {
    return items_.next_in_space[item_slot];
}

serakki::slot::Slot Runtime::find_item(serakki::identity::Identity id) const noexcept {
    const auto *found_slot = items_.by_id.find(id);
    return found_slot ? *found_slot : kNoSlot;
}

bool Runtime::live(serakki::item::handle::ItemHandle handle) const noexcept {
    return handle.slot < items_.ids.size() &&
           items_.ids[handle.slot] != 0 &&
           items_.generations[handle.slot] == handle.generation;
}

serakki::item::handle::ItemHandle Runtime::handle_of(serakki::slot::Slot slot) const noexcept {
    return {slot, items_.generations[slot]};
}

serakki::identity::Identity Runtime::item_id(serakki::slot::Slot item_slot) const noexcept {
    return items_.ids[item_slot];
}

serakki::identity::Identity Runtime::item_rev(serakki::slot::Slot item_slot) const noexcept {
    return items_.revisions[item_slot];
}

DefIdx Runtime::item_def(serakki::slot::Slot item_slot) const noexcept {
    return items_.definitions[item_slot];
}

serakki::uid::Uid Runtime::item_uid(serakki::slot::Slot item_slot) const noexcept {
    return config_.item(items_.definitions[item_slot]).uid;
}

serakki::board::location::Location Runtime::item_loc(serakki::slot::Slot item_slot) const noexcept {
    return items_.locations[item_slot];
}

serakki::slot::Slot Runtime::item_space_slot(serakki::slot::Slot item_slot) const noexcept {
    return items_.space_slots[item_slot];
}

serakki::identity::Identity Runtime::item_hold(serakki::slot::Slot item_slot) const noexcept {
    return items_.holds[item_slot];
}

serakki::slot::Slot Runtime::item_job_slot(serakki::slot::Slot item_slot) const noexcept {
    return items_.job_slots[item_slot];
}

item::OrderKey Runtime::item_order_key(serakki::slot::Slot item_slot) const noexcept {
    return items_.order_keys[item_slot];
}

serakki::item::runtime::CounterMask Runtime::item_counter_mask(serakki::slot::Slot item_slot) const noexcept {
    return items_.counter_masks[item_slot];
}

bool Runtime::item_has_counters_field(serakki::slot::Slot item_slot) const noexcept {
    return items_.has_counters[item_slot];
}

std::span<const serakki::counter::runtime::CounterRuntime> Runtime::item_counters(serakki::slot::Slot item_slot) const noexcept {
    return items_.counters[item_slot];
}

bool Runtime::item_has_schedule(serakki::slot::Slot item_slot) const noexcept {
    return items_.has_schedule[item_slot];
}

serakki::slot::SlotCount Runtime::item_slot_count() const noexcept {
    return items_.ids.size();
}

serakki::item::state::ItemState Runtime::read_item_state(Slot item_slot, bool include_hold) const {
    serakki::item::state::ItemState state{};
    state.id = items_.ids[item_slot];
    state.revision = items_.revisions[item_slot];
    state.hold = include_hold ? items_.holds[item_slot] : 0;
    state.def_uid = config_.item(items_.definitions[item_slot]).uid;
    state.location = items_.locations[item_slot];
    if (items_.has_counters[item_slot]) {
        state.counters.emplace();
        state.counters->reserve(items_.counters[item_slot].size());
        for (const auto &counter : items_.counters[item_slot]) state.counters->push_back({counter.uid, counter.state});
    }
    if (items_.has_schedule[item_slot]) {
        const auto &definition = config_.item(items_.definitions[item_slot]);
        state.schedule.emplace();
        state.schedule->reserve(definition.interval_receipts.size());
        for (std::uint32_t interval_slot = 0; interval_slot < definition.interval_receipts.size(); ++interval_slot) {
            const auto &interval = definition.intervals[definition.interval_receipts[interval_slot]];
            state.schedule->push_back({interval.uid, item_timer_remaining(item_slot, interval_slot)});
        }
    }
    return state;
}

}
