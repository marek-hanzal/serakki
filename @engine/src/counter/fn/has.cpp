#include "counter/fn/has.hpp"

#include "counter-runtime/schema/counter_runtime.hpp"
#include "definition/schema/index.hpp"
#include "item/schema/items.hpp"
#include "slot/schema/slot.hpp"
#include "vector/fn/view.hpp"

#include <cstdint>
#include <span>
#include <vector>

namespace serakki::counter {

    using serakki::definition::kNoIndex;
    using serakki::item::Items;
    using serakki::slot::Slot;

    bool has(const Items &items, Slot item_slot, definition::Index counter_index) noexcept {
        if (counter_index == kNoIndex) {
            return false;
        }
        if (counter_index < 64) {
            return (items.counter_masks[item_slot] & (std::uint64_t{1} << counter_index)) != 0;
        }
        for (const auto &counter : vector::view(items.counter_entries[item_slot])) {
            if (counter.definition_index == counter_index) {
                return true;
            }
        }
        return false;
    }

} // namespace serakki::counter
