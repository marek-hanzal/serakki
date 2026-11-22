#pragma once

#include "slot/schema/slot.hpp"

namespace serakki::runtime {
class Runtime;
}

namespace neon {
class Skb3Writer;

void write_live_item(Skb3Writer &w, const serakki::runtime::Runtime &world, serakki::slot::Slot item_slot, bool include_hold = true);
void write_world_state(Skb3Writer &w, const serakki::runtime::Runtime &world, bool include_hold = true);

} // namespace neon
