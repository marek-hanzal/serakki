#include "runtime/service/runtime.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "kernel/small_vec.hpp"
#include "item/schema/items.hpp"
#include "space/schema/spaces.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "uid/schema/uid.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/catalog.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::runtime {

using serakki::slot::Slot;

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
