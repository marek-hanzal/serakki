#include "counter/fn/has.hpp"

#include "counter-runtime/schema/counter_runtime.hpp"
#include "kernel/types.hpp"
#include "item/schema/items.hpp"
#include "slot/schema/slot.hpp"
#include "kernel/small_vec.hpp"

#include <cstdint>
#include <vector>

namespace serakki::counter {

using neon::DefIdx;
using neon::kNoDef;
using serakki::item::Items;
using serakki::slot::Slot;

bool has(const Items &items, Slot item_slot, DefIdx counter_index) noexcept {
    if (counter_index == kNoDef) return false;
    if (counter_index < 64) return (items.counter_masks[item_slot] & (std::uint64_t{1} << counter_index)) != 0;
    for (const auto &counter : items.counter_entries[item_slot]) {
        if (counter.definition_index == counter_index) return true;
    }
    return false;
}

}
