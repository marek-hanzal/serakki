#pragma once

#include "identity/schema/identity.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "runtime-space/schema/inventory_list.hpp"
#include "runtime-space/schema/inventory_owner_count.hpp"
#include "runtime/schema/live_count.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"
#include "space-address/schema/index.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::runtime {
class Runtime;
}

namespace serakki::runtime::space {

/*
 * Space slots and the indexes that find them by identity, address or owner.
 * The linked lists define checkpoint order. Freed slots stay deferred while
 * the current command can still restore a Space to its original slot.
 */
struct Spaces {
    [[nodiscard]] LiveCount count() const noexcept;
    [[nodiscard]] serakki::slot::Slot first() const noexcept;
    [[nodiscard]] serakki::slot::Slot next(serakki::slot::Slot space_slot) const noexcept;
    [[nodiscard]] const serakki::space::runtime::SpaceRuntime &operator[](serakki::slot::Slot space_slot) const noexcept;
    [[nodiscard]] serakki::slot::Slot find(serakki::identity::Identity space_id) const noexcept;

    /*
     * Finds the Space initialized for this owner and creating definition,
     * including after a reset changes its active definition. Returns
     * kNoSlot if the address is absent.
     */
    [[nodiscard]] serakki::slot::Slot find(
        serakki::identity::Identity owner_id, serakki::uid::Uid creating_def
    ) const noexcept;
    [[nodiscard]] serakki::slot::Slot first_owned(serakki::identity::Identity owner_id) const noexcept;
    [[nodiscard]] serakki::slot::Slot next_owned(serakki::slot::Slot space_slot) const noexcept;
    [[nodiscard]] InventoryOwnerCount inventory_owner_count() const noexcept;

    /*
     * Returns the first Space slot with an Atmosphere override, or kNoSlot
     * for an empty list. Snapshot capture and SKB3 share the Game map's key
     * order so both store the same sequence. IDs below UINT32_MAX go in
     * ascending order. The other IDs follow insertion order.
     */
    [[nodiscard]] serakki::slot::Slot first_override() const noexcept;

    /*
     * Returns the next Space slot with an override, or kNoSlot at the end.
     * Pass a slot yielded by the traversal in the same Runtime snapshot.
     */
    [[nodiscard]] serakki::slot::Slot next_override(serakki::slot::Slot space_slot) const noexcept;

    /* Inspect slot reuse, including slots without a live Space. */
    [[nodiscard]] const std::vector<serakki::space::runtime::SpaceRuntime> &slots() const noexcept;

  private:
    friend class serakki::runtime::Runtime;

    void link_order(serakki::slot::Slot space_slot, serakki::slot::Slot previous_slot, serakki::slot::Slot next_slot);
    void unlink_order(serakki::slot::Slot space_slot);
    void link_owned(serakki::slot::Slot space_slot, serakki::slot::Slot previous_slot, serakki::slot::Slot next_slot);
    void unlink_owned(serakki::slot::Slot space_slot);

    std::vector<serakki::space::runtime::SpaceRuntime> rows;
    serakki::slot::SlotVector free_slots;
    serakki::slot::SlotVector deferred_free;
    serakki::slot::Slot head = neon::kNoSlot;
    serakki::slot::Slot tail = neon::kNoSlot;
    LiveCount live_count = 0;

    /* Overrides in checkpoint order and transitions still blending. */
    serakki::slot::Slot atmosphere_head = neon::kNoSlot;
    serakki::slot::Slot atmosphere_tail = neon::kNoSlot;
    serakki::slot::Slot numeric_atmosphere_tail = neon::kNoSlot;
    serakki::slot::Slot transition_head = neon::kNoSlot;
    serakki::slot::Slot transition_tail = neon::kNoSlot;

    neon::FlatMap<serakki::identity::Identity, serakki::slot::Slot> by_id;
    serakki::space::address::Index by_address;
    neon::FlatMap<serakki::identity::Identity, InventoryList> by_owner;
};

}
