#include "item-hold/fn/acquire.hpp"

#include "board-location/schema/location.hpp"
#include "item-hold/schema/hold.hpp"
#include "item-reference/schema/board.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"

#include <optional>

namespace serakki::item::hold {

std::optional<Hold> acquire(
    serakki::runtime::Runtime &runtime,
    const serakki::item::reference::Board &item_reference
) {
    const auto &items = runtime.items();
    const serakki::slot::Slot item_slot = items.find(item_reference.id);
    if (item_slot == neon::kNoSlot || runtime.item_uid(item_slot) != item_reference.def_uid ||
        items.location(item_slot) != item_reference.location || items.hold(item_slot) != 0)
        return std::nullopt;

    return Hold{item_reference.id, runtime.hold_item(item_slot)};
}

}
