#include "item-state/fn/capture.hpp"

#include "board-location/schema/location.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "interval/fn/schedule.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "slot/schema/slot.hpp"
#include "vector/fn/view.hpp"
#include "vector/schema/vector.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <vector>

namespace serakki::item::state {

    using serakki::slot::Slot;

    serakki::item::state::ItemState capture(
        const serakki::item::Items &items,
        const serakki::item::Catalog &catalog,
        const serakki::session::Header &header,
        Slot item_slot,
        bool include_hold
    ) {
        serakki::item::state::ItemState state{};
        state.id = items.ids[item_slot];
        state.revision = items.revisions[item_slot];
        state.hold = include_hold ? items.holds[item_slot] : 0;
        state.def_uid = catalog.entries[items.definitions[item_slot]].uid;
        state.location = items.locations[item_slot];
        if (items.has_counters[item_slot]) {
            const auto counters = vector::view(items.counter_entries[item_slot]);
            state.counters.emplace();
            state.counters->reserve(counters.size());
            for (const auto &counter : counters) {
                state.counters->push_back({counter.uid, counter.state});
            }
        }
        if (items.deadlines[item_slot].size != 0) {
            const auto &intervals = catalog.entries[items.definitions[item_slot]].intervals;
            state.schedule.emplace();
            state.schedule->reserve(intervals.by_uid.size());
            for (std::uint32_t deadline_slot = 0; deadline_slot < intervals.by_uid.size(); ++deadline_slot) {
                const auto &interval = intervals.authored[intervals.by_uid[deadline_slot]];
                state.schedule->push_back(
                    {interval.uid, serakki::interval::remaining(items, header, item_slot, deadline_slot)}
                );
            }
        }
        return state;
    }

} // namespace serakki::item::state
