#include "runtime-space/schema/spaces.hpp"

#include "identity/schema/identity.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "runtime-space/schema/inventory_list.hpp"
#include "runtime-space/schema/inventory_owner_count.hpp"
#include "runtime/schema/live_count.hpp"
#include "slot/schema/slot.hpp"
#include "space-address/fn/find.hpp"
#include "space-address/schema/key.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::runtime::space {

using neon::kNoSlot;

LiveCount Spaces::count() const noexcept {
    return live_count;
}

serakki::slot::Slot Spaces::first() const noexcept {
    return head;
}

serakki::slot::Slot Spaces::next(serakki::slot::Slot space_slot) const noexcept {
    return rows[space_slot].next_space;
}

const serakki::space::runtime::SpaceRuntime &Spaces::operator[](serakki::slot::Slot space_slot) const noexcept {
    return rows[space_slot];
}

serakki::slot::Slot Spaces::find(serakki::identity::Identity space_id) const noexcept {
    const auto *found_slot = by_id.find(space_id);
    return found_slot ? *found_slot : kNoSlot;
}

serakki::slot::Slot Spaces::find(
    serakki::identity::Identity owner_id, serakki::uid::Uid creating_def
) const noexcept {
    return serakki::space::address::find(by_address, {owner_id, creating_def});
}

serakki::slot::Slot Spaces::first_owned(serakki::identity::Identity owner_id) const noexcept {
    if (by_owner.empty()) return kNoSlot;
    const auto *list = by_owner.find(owner_id);
    return list ? list->head : kNoSlot;
}

serakki::slot::Slot Spaces::next_owned(serakki::slot::Slot space_slot) const noexcept {
    return rows[space_slot].owner_next;
}

InventoryOwnerCount Spaces::inventory_owner_count() const noexcept {
    return by_owner.size();
}

serakki::slot::Slot Spaces::first_override() const noexcept {
    return atmosphere_head;
}

serakki::slot::Slot Spaces::next_override(serakki::slot::Slot space_slot) const noexcept {
    return rows[space_slot].atmosphere_next;
}

const std::vector<serakki::space::runtime::SpaceRuntime> &Spaces::slots() const noexcept {
    return rows;
}

}
