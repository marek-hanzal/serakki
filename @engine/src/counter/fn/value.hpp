#pragma once

#include "counter/schema/value.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"

#include <optional>

namespace serakki::runtime::item {
struct Items;
}

namespace serakki::counter {

/*
 * Reads a Counter from the Item at the caller's current snapshot.
 * An absent Counter has no value, including when a rewind hides its addition.
 */
[[nodiscard]] std::optional<Value> value(
    const serakki::runtime::item::Items &items, serakki::slot::Slot item_slot, neon::DefIdx counter_index
) noexcept;

}
