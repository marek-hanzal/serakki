#include "space/fn/find.hpp"

#include "flat-map/fn/find.hpp"
#include "flat-map/schema/map.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "space/schema/inventory_list.hpp"
#include "space/schema/spaces.hpp"

namespace serakki::space {

    slot::Slot find(const Spaces &spaces, identity::Identity space_id) noexcept {
        const auto *found_slot = flat_map::find(spaces.by_id, space_id);
        return found_slot ? *found_slot : slot::kNoSlot;
    }

    slot::Slot first_owned(const Spaces &spaces, identity::Identity owner_id) noexcept {
        if (spaces.by_owner.entry_count == 0) {
            return slot::kNoSlot;
        }
        const auto *list = flat_map::find(spaces.by_owner, owner_id);
        return list ? list->head : slot::kNoSlot;
    }

} // namespace serakki::space
