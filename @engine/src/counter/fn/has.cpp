#include "counter/fn/has.hpp"

#include "counter-runtime/schema/counter_runtime.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/items.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>
#include <span>

namespace serakki::counter {

using neon::DefIdx;
using neon::kNoDef;
using serakki::runtime::item::Items;
using serakki::slot::Slot;

bool has(const Items &items, Slot item_slot, DefIdx counter_index) noexcept {
    if (counter_index == kNoDef) return false;
    if (counter_index < 64) return (items.counter_mask(item_slot) & (std::uint64_t{1} << counter_index)) != 0;
    for (const auto &counter : items.counters(item_slot)) {
        if (counter.definition_index == counter_index) return true;
    }
    return false;
}

}
