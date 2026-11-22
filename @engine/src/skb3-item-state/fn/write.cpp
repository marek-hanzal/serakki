#include "skb3-item-state/fn/write.hpp"

#include "item-state/schema/item_state.hpp"
#include "board-location/schema/location.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "protocol/skb3_writer.hpp"
#include "skb3-counter/fn/write.hpp"

#include <cstdint>
#include <optional>
#include <vector>

namespace serakki::skb3::item::state {

void write(neon::Skb3Writer &writer, const serakki::item::state::ItemState &item) {
    writer.varint(item.id);
    writer.varint(item.revision);
    const std::uint8_t flags = static_cast<std::uint8_t>(
        (item.hold ? 1U : 0U) | (item.counters ? 2U : 0U) | (item.schedule ? 4U : 0U)
    );
    writer.u8(flags);
    if (item.hold) writer.varint(item.hold);
    writer.varint(item.def_uid);
    writer.write_loc(item.location);
    if (item.counters) {
        writer.varint(item.counters->size());
        for (const auto &counter : *item.counters) {
            writer.varint(counter.uid);
            serakki::skb3::counter::write(writer, counter.state);
        }
    }
    if (item.schedule) {
        writer.varint(item.schedule->size());
        for (const auto &interval : *item.schedule) {
            writer.varint(interval.uid);
            writer.varint(interval.remaining_ms);
        }
    }
}

}
