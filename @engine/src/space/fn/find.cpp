#include "space/fn/find.hpp"

#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "space/schema/inventory_list.hpp"
#include "space/schema/spaces.hpp"

namespace serakki::space {

slot::Slot find(const Spaces &spaces, identity::Identity space_id) noexcept {
    const auto *found_slot = spaces.by_id.find(space_id);
    return found_slot ? *found_slot : neon::kNoSlot;
}

slot::Slot first_owned(const Spaces &spaces, identity::Identity owner_id) noexcept {
    if (spaces.by_owner.empty()) return neon::kNoSlot;
    const auto *list = spaces.by_owner.find(owner_id);
    return list ? list->head : neon::kNoSlot;
}

}
