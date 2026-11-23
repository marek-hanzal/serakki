#include "item-hold/fn/release.hpp"

#include "item-hold/schema/hold.hpp"
#include "kernel/types.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::item::hold {

bool release(serakki::runtime::Runtime &runtime, Hold hold) {
    if (hold.hold_id == 0) return false;
    const auto &items = runtime.items();
    const serakki::slot::Slot item_slot = items.find(hold.item_id);
    if (item_slot == neon::kNoSlot || items.hold(item_slot) != hold.hold_id) return false;
    runtime.release_hold(item_slot);
    return true;
}

}
