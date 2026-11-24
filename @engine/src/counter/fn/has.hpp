#pragma once

#include "definition/schema/index.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::item {
    struct Items;
}

namespace serakki::counter {

    /*
     * Checks for a compiled Counter definition on the Item occupying this slot.
     * The per-Item mask answers the first 64 definitions without reading entries.
     */
    [[nodiscard]] bool has(
        const serakki::item::Items &items,
        serakki::slot::Slot item_slot,
        definition::Index counter_index
    ) noexcept;

} // namespace serakki::counter
