#pragma once

namespace serakki::runtime {
class Runtime;
}

namespace neon {
class Skb3Writer;

void write_world_state(Skb3Writer &w, const serakki::runtime::Runtime &world, bool include_hold = true);

} // namespace neon
