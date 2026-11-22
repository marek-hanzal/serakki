#include "runtime/service/runtime.hpp"

#include "identity/schema/identity.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "runtime-space/schema/inventory_list.hpp"
#include "runtime-space/schema/inventory_owner_count.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime/schema/live_count.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::runtime {

using neon::kNoSlot;

LiveCount Runtime::space_count() const noexcept {
    return spaces_.count;
}

serakki::slot::Slot Runtime::first_space() const noexcept {
    return spaces_.head;
}

serakki::slot::Slot Runtime::next_space(serakki::slot::Slot space_slot) const noexcept {
    return spaces_.rows[space_slot].next_space;
}

const serakki::space::runtime::SpaceRuntime &Runtime::space(serakki::slot::Slot space_slot) const noexcept {
    return spaces_.rows[space_slot];
}

serakki::slot::Slot Runtime::find_space(serakki::identity::Identity id) const noexcept {
    const auto *found_slot = spaces_.by_id.find(id);
    return found_slot ? *found_slot : kNoSlot;
}

serakki::slot::Slot Runtime::find_space_addr(
    serakki::identity::Identity owner_id, serakki::uid::Uid creating_def
) const noexcept {
    const auto *found_slot = spaces_.by_address.find({owner_id, creating_def});
    return found_slot ? *found_slot : kNoSlot;
}

serakki::slot::Slot Runtime::first_owned_space(serakki::identity::Identity owner_id) const noexcept {
    if (spaces_.by_owner.empty()) return kNoSlot;
    const auto *list = spaces_.by_owner.find(owner_id);
    return list ? list->head : kNoSlot;
}

serakki::slot::Slot Runtime::next_owned_space(serakki::slot::Slot space_slot) const noexcept {
    return spaces_.rows[space_slot].owner_next;
}

space::InventoryOwnerCount Runtime::inventory_owner_count() const noexcept {
    return spaces_.by_owner.size();
}

const std::vector<serakki::space::runtime::SpaceRuntime> &Runtime::space_slots() const noexcept {
    return spaces_.rows;
}

}
