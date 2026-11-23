#include "item/fn/find.hpp"

#include "item/schema/items.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"

namespace serakki::item {

slot::Slot find(const Items &items, identity::Identity item_id) noexcept {
    const auto *found_slot = items.by_id.find(item_id);
    return found_slot ? *found_slot : neon::kNoSlot;
}

}
