#pragma once

#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::runtime::item {
struct Items;
}

namespace serakki::counter {

/*
 * Checks for a compiled Counter definition on the Item occupying this slot.
 * The per-Item mask answers the first 64 definitions without reading entries.
 */
[[nodiscard]] bool has(
    const serakki::runtime::item::Items &items, serakki::slot::Slot item_slot, neon::DefIdx counter_index
) noexcept;

}
