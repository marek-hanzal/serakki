#include "skb3-item-state/fn/write.hpp"

#include "item-state/schema/item_state.hpp"
#include "board-location/schema/location.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime/service/runtime.hpp"
#include "skb3-counter/fn/write.hpp"
#include "skb3-location/fn/write.hpp"
#include "skb3-writer/fn/write.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <vector>

namespace serakki::skb3::item::state {

void write(Writer &writer, const serakki::item::state::ItemState &item) {
    writer::varint(writer, item.id);
    writer::varint(writer, item.revision);
    const std::uint8_t flags = static_cast<std::uint8_t>(
        (item.hold ? 1U : 0U) | (item.counters ? 2U : 0U) | (item.schedule ? 4U : 0U)
    );
    writer::u8(writer, flags);
    if (item.hold) writer::varint(writer, item.hold);
    writer::varint(writer, item.def_uid);
    location::write(writer, item.location);
    if (item.counters) {
        writer::varint(writer, item.counters->size());
        for (const auto &counter : *item.counters) {
            writer::varint(writer, counter.uid);
            serakki::skb3::counter::write(writer, counter.state);
        }
    }
    if (item.schedule) {
        writer::varint(writer, item.schedule->size());
        for (const auto &interval : *item.schedule) {
            writer::varint(writer, interval.uid);
            writer::varint(writer, interval.remaining_ms);
        }
    }
}

void write(
    Writer &writer,
    const serakki::runtime::Runtime &runtime,
    serakki::slot::Slot item_slot,
    bool include_hold
) {
    const auto &items = runtime.items();
    const serakki::identity::Identity hold_id = include_hold ? items.hold(item_slot) : 0;
    const bool has_counters = items.has_counters_field(item_slot);
    const bool has_schedule = items.has_schedule(item_slot);
    writer::varint(writer, items.id(item_slot));
    writer::varint(writer, items.revision(item_slot));
    const std::uint8_t flags = static_cast<std::uint8_t>(
        (hold_id ? 1U : 0U) | (has_counters ? 2U : 0U) | (has_schedule ? 4U : 0U)
    );
    writer::u8(writer, flags);
    if (hold_id) writer::varint(writer, hold_id);
    writer::varint(writer, runtime.item_uid(item_slot));
    location::write(writer, items.location(item_slot));
    if (has_counters) {
        const auto counters = items.counters(item_slot);
        writer::varint(writer, counters.size());
        for (const auto &counter : counters) {
            writer::varint(writer, counter.uid);
            serakki::skb3::counter::write(writer, counter.state);
        }
    }
    if (has_schedule) {
        const auto &definition = runtime.config().item(items.definition_index(item_slot));
        writer::varint(writer, definition.interval_receipts.size());
        for (std::uint32_t receipt_slot = 0; receipt_slot < definition.interval_receipts.size(); ++receipt_slot) {
            const auto &interval = definition.intervals[definition.interval_receipts[receipt_slot]];
            writer::varint(writer, interval.uid);
            writer::varint(writer, runtime.item_timer_remaining(item_slot, receipt_slot));
        }
    }
}

}
