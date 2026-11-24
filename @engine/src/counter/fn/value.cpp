#include "counter/fn/value.hpp"

#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "counter/schema/value.hpp"
#include "definition/schema/index.hpp"
#include "item/schema/items.hpp"
#include "slot/schema/slot.hpp"
#include "vector/fn/view.hpp"

#include <cstdint>
#include <optional>
#include <span>
#include <vector>

namespace serakki::counter {

    using serakki::definition::kNoIndex;
    using serakki::item::Items;
    using serakki::slot::Slot;

    std::optional<Value> value(const Items &items, Slot item_slot, definition::Index counter_index) noexcept {
        if (counter_index == kNoIndex) {
            return {};
        }
        if (counter_index < 64 && (items.counter_masks[item_slot] & (std::uint64_t{1} << counter_index)) == 0) {
            return {};
        }
        for (const auto &counter : vector::view(items.counter_entries[item_slot])) {
            if (counter.definition_index == counter_index) {
                return counter.state.value;
            }
        }
        return {};
    }

} // namespace serakki::counter
