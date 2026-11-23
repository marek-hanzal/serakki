#include "runtime/service/runtime.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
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
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/catalog.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <vector>

namespace serakki::runtime {

using neon::DefIdx;
using neon::kNoSlot;
using serakki::slot::Slot;

LiveCount item::Items::count() const noexcept {
    return live_count;
}

Slot item::Items::first() const noexcept {
    return head;
}

Slot item::Items::next(Slot item_slot) const noexcept {
    return next_in_order[item_slot];
}

Slot item::Items::find(serakki::identity::Identity item_id) const noexcept {
    const auto *found_slot = by_id.find(item_id);
    return found_slot ? *found_slot : kNoSlot;
}

serakki::item::handle::ItemHandle item::Items::handle_of(Slot item_slot) const noexcept {
    return {item_slot, generations[item_slot]};
}

bool item::Items::live(serakki::item::handle::ItemHandle handle) const noexcept {
    return handle.slot < ids.size() && ids[handle.slot] != 0 && generations[handle.slot] == handle.generation;
}

serakki::identity::Identity item::Items::id(Slot item_slot) const noexcept {
    return ids[item_slot];
}

serakki::identity::Identity item::Items::revision(Slot item_slot) const noexcept {
    return revisions[item_slot];
}

DefIdx item::Items::definition_index(Slot item_slot) const noexcept {
    return definitions[item_slot];
}

serakki::board::location::Location item::Items::location(Slot item_slot) const noexcept {
    return locations[item_slot];
}

Slot item::Items::space_slot(Slot item_slot) const noexcept {
    return space_slots[item_slot];
}

serakki::identity::Identity item::Items::hold(Slot item_slot) const noexcept {
    return holds[item_slot];
}

Slot item::Items::job_slot(Slot item_slot) const noexcept {
    return job_slots[item_slot];
}

item::OrderKey item::Items::order_key(Slot item_slot) const noexcept {
    return order_keys[item_slot];
}

serakki::item::runtime::CounterMask item::Items::counter_mask(Slot item_slot) const noexcept {
    return counter_masks[item_slot];
}

bool item::Items::has_counters_field(Slot item_slot) const noexcept {
    return has_counters[item_slot];
}

std::span<const serakki::counter::runtime::CounterRuntime> item::Items::counters(Slot item_slot) const noexcept {
    return counter_entries[item_slot];
}

bool item::Items::has_schedule(Slot item_slot) const noexcept {
    return schedule_present[item_slot];
}

serakki::slot::SlotCount item::Items::slot_count() const noexcept {
    return ids.size();
}

serakki::slot::Slot Runtime::first_space_item(serakki::slot::Slot space_slot) const noexcept {
    return spaces_.rows[space_slot].item_head;
}

serakki::slot::Slot Runtime::next_space_item(serakki::slot::Slot item_slot) const noexcept {
    return items_.next_in_space[item_slot];
}

serakki::uid::Uid Runtime::item_uid(serakki::slot::Slot item_slot) const noexcept {
    return config_.items.entries[items_.definitions[item_slot]].uid;
}

serakki::item::state::ItemState Runtime::read_item_state(Slot item_slot, bool include_hold) const {
    serakki::item::state::ItemState state{};
    state.id = items_.ids[item_slot];
    state.revision = items_.revisions[item_slot];
    state.hold = include_hold ? items_.holds[item_slot] : 0;
    state.def_uid = config_.items.entries[items_.definitions[item_slot]].uid;
    state.location = items_.locations[item_slot];
    if (items_.has_counters[item_slot]) {
        const auto &counters = items_.counter_entries[item_slot];
        state.counters.emplace();
        state.counters->reserve(counters.size());
        for (const auto &counter : counters) state.counters->push_back({counter.uid, counter.state});
    }
    if (items_.schedule_present[item_slot]) {
        const auto &intervals = config_.items.entries[items_.definitions[item_slot]].intervals;
        state.schedule.emplace();
        state.schedule->reserve(intervals.by_uid.size());
        for (std::uint32_t receipt_slot = 0; receipt_slot < intervals.by_uid.size(); ++receipt_slot) {
            const auto &interval = intervals.authored[intervals.by_uid[receipt_slot]];
            state.schedule->push_back({interval.uid, item_timer_remaining(item_slot, receipt_slot)});
        }
    }
    return state;
}

}
