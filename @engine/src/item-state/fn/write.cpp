#include "item-state/fn/write.hpp"
#include "board-location/fn/write.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/fn/write.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "identity/schema/identity.hpp"
#include "interval/fn/schedule.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "session/schema/session.hpp"
#include "skb3-writer/fn/write.hpp"
#include "vector/fn/view.hpp"
#include "vector/schema/vector.hpp"

#include <cstdint>
#include <memory>
#include <optional>
#include <span>
#include <vector>

namespace serakki::item::state::skb3 {

    namespace wire = serakki::skb3;

    void write(serakki::skb3::Writer &writer, const serakki::item::state::ItemState &item) {
        wire::writer::varint(writer, item.id);
        wire::writer::varint(writer, item.revision);
        const std::uint8_t flags =
            static_cast<std::uint8_t>((item.hold ? 1U : 0U) | (item.counters ? 2U : 0U) | (item.schedule ? 4U : 0U));
        wire::writer::u8(writer, flags);
        if (item.hold) {
            wire::writer::varint(writer, item.hold);
        }
        wire::writer::varint(writer, item.def_uid);
        serakki::board::location::skb3::write(writer, item.location);
        if (item.counters) {
            wire::writer::varint(writer, item.counters->size());
            for (const auto &counter : *item.counters) {
                wire::writer::varint(writer, counter.uid);
                serakki::counter::state::skb3::write(writer, counter.state);
            }
        }
        if (item.schedule) {
            wire::writer::varint(writer, item.schedule->size());
            for (const auto &interval : *item.schedule) {
                wire::writer::varint(writer, interval.uid);
                wire::writer::varint(writer, interval.remaining_ms);
            }
        }
    }

    void write(
        serakki::skb3::Writer &writer,
        const serakki::session::Session &session,
        serakki::slot::Slot item_slot,
        bool include_hold
    ) {
        const auto &items = session.items;
        const serakki::identity::Identity hold_id = include_hold ? items.holds[item_slot] : 0;
        const bool has_counters = items.has_counters[item_slot];
        const bool has_schedule = items.deadlines[item_slot].size != 0;
        wire::writer::varint(writer, items.ids[item_slot]);
        wire::writer::varint(writer, items.revisions[item_slot]);
        const std::uint8_t flags =
            static_cast<std::uint8_t>((hold_id ? 1U : 0U) | (has_counters ? 2U : 0U) | (has_schedule ? 4U : 0U));
        wire::writer::u8(writer, flags);
        if (hold_id) {
            wire::writer::varint(writer, hold_id);
        }
        wire::writer::varint(writer, serakki::item::definition_uid(session.items, session.config->items, item_slot));
        serakki::board::location::skb3::write(writer, items.locations[item_slot]);
        if (has_counters) {
            const auto counters = vector::view(items.counter_entries[item_slot]);
            wire::writer::varint(writer, counters.size());
            for (const auto &counter : counters) {
                wire::writer::varint(writer, counter.uid);
                serakki::counter::state::skb3::write(writer, counter.state);
            }
        }
        if (has_schedule) {
            const auto &intervals = session.config->items.entries[items.definitions[item_slot]].intervals;
            wire::writer::varint(writer, intervals.by_uid.size());
            for (std::uint32_t deadline_slot = 0; deadline_slot < intervals.by_uid.size(); ++deadline_slot) {
                const auto &interval = intervals.authored[intervals.by_uid[deadline_slot]];
                wire::writer::varint(writer, interval.uid);
                wire::writer::varint(
                    writer,
                    serakki::interval::remaining(session.items, session.header, item_slot, deadline_slot)
                );
            }
        }
    }

} // namespace serakki::item::state::skb3
