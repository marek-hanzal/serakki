#pragma once

namespace neon {
class Skb3Writer;
}

namespace serakki::item::state {
struct ItemState;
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

}
