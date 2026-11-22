#include "counter/fn/value.hpp"

#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/items.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>
#include <optional>
#include <span>

namespace serakki::counter {

using neon::CounterVal;
using neon::DefIdx;
using neon::kNoDef;
using serakki::runtime::item::Items;
using serakki::slot::Slot;

std::optional<CounterVal> value(const Items &items, Slot item_slot, DefIdx counter_index) noexcept {
    if (counter_index == kNoDef) return {};
    if (counter_index < 64 && (items.counter_mask(item_slot) & (std::uint64_t{1} << counter_index)) == 0)
        return {};
    for (const auto &counter : items.counters(item_slot)) {
        if (counter.definition_index == counter_index) return counter.state.value;
    }
    return {};
}

}
