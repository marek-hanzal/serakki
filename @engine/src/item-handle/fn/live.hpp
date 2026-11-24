#pragma once

#include "item-handle/schema/item_handle.hpp"
#include "item/schema/items.hpp"

#include <vector>

namespace serakki::item::handle {

    /* Checks that the captured occupant still owns the slot before deferred work runs. */
    [[nodiscard]] inline bool live(const Items &items, ItemHandle handle) noexcept {
        return handle.slot < items.ids.size() && items.ids[handle.slot] != 0 &&
               items.generations[handle.slot] == handle.generation;
    }

} // namespace serakki::item::handle
