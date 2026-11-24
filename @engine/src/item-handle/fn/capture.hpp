#pragma once

#include "item-handle/schema/item_handle.hpp"
#include "item/schema/items.hpp"
#include "slot/schema/slot.hpp"

#include <vector>

namespace serakki::item::handle {

    /* Captures the occupant of an admitted live slot for deferred work in the same Session. */
    [[nodiscard]] inline ItemHandle capture(const Items &items, slot::Slot item_slot) noexcept {
        return {item_slot, items.generations[item_slot]};
    }

} // namespace serakki::item::handle
