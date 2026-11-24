#include "item/fn/find.hpp"

#include "flat-map/fn/find.hpp"
#include "identity/schema/identity.hpp"
#include "item/schema/items.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::item {

    slot::Slot find(const Items &items, identity::Identity item_id) noexcept {
        const auto *found_slot = flat_map::find(items.by_id, item_id);
        return found_slot ? *found_slot : slot::kNoSlot;
    }

} // namespace serakki::item
