#include "item-hold/fn/acquire.hpp"

#include "board-location/schema/location.hpp"
#include "item-hold/schema/hold.hpp"
#include "item-reference/schema/board.hpp"
#include "kernel/types.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"

#include <optional>
#include <vector>

namespace serakki::item::hold {

std::optional<Hold> acquire(
    serakki::runtime::Runtime &runtime,
    const serakki::item::reference::Board &item_reference
) {
    const auto &items = runtime.items();
    const serakki::slot::Slot item_slot = serakki::item::find(items, item_reference.id);
    if (item_slot == neon::kNoSlot || runtime.item_uid(item_slot) != item_reference.def_uid ||
        items.locations[item_slot] != item_reference.location || items.holds[item_slot] != 0)
        return std::nullopt;

    return Hold{item_reference.id, runtime.hold_item(item_slot)};
}

}
