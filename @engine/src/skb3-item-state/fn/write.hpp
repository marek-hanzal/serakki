#pragma once

#include "slot/schema/slot.hpp"

namespace neon {
class Skb3Writer;
}

namespace serakki::item::state {
struct ItemState;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::skb3::item::state {

/*
 * Appends one captured Item state to an SKB3 reply. Removal uses the last
 * state before retirement. Apply/Receive captures both participants before
 * the interaction and each survivor afterwards. The field mask preserves
 * the optional hold and distinguishes omitted Counter and Interval lists
 * from lists that are present but empty.
 */
void write(neon::Skb3Writer &writer, const serakki::item::state::ItemState &item);

/*
 * Appends the same StateItem layout directly from a live Runtime slot,
 * including current Counter values and the time remaining on each Interval.
 * Command and Studio replies can include the active interaction hold.
 * Durable checkpoints omit it by passing false for include_hold.
 */
void write(
    neon::Skb3Writer &writer,
    const serakki::runtime::Runtime &runtime,
    serakki::slot::Slot item_slot,
    bool include_hold = true
);

}
