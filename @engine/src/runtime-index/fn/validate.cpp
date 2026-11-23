#include "runtime-index/fn/validate.hpp"

#include "board/fn/occupant.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "identity/schema/identity.hpp"
#include "kernel/types.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-item/schema/items.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/catalog.hpp"

#include <cstddef>
#include <cstdint>
#include <stdexcept>
#include <unordered_map>
#include <utility>
#include <vector>

namespace serakki::runtime::index {

using neon::kNoSlot;
using serakki::identity::Identity;
using serakki::slot::Slot;
using serakki::slot::SlotVector;

void validate(const Runtime &world) {
    const auto &config = world.config();
    const auto &spaces = world.spaces();
    const auto &items = world.items();
    std::uint32_t counted_items = 0;
    for (Slot item_slot = items.first(); item_slot != kNoSlot; item_slot = items.next(item_slot)) {
        ++counted_items;
        const auto location = items.location(item_slot);
        const Slot space_slot = spaces.find(location.space);
        if (space_slot == kNoSlot || items.space_slot(item_slot) != space_slot)
            throw std::logic_error("Item space slot mismatch.");
        if (serakki::board::occupant(spaces[space_slot], location.x, location.y) != item_slot)
            throw std::logic_error("Grid occupant index mismatch.");
    }
    if (counted_items != items.count())
        throw std::logic_error("Live item count mismatch.");
    std::uint32_t counted_spaces = 0;
    std::unordered_map<Identity, SlotVector> expected_spaces_by_owner;
    for (Slot space_slot = spaces.first(); space_slot != kNoSlot; space_slot = spaces.next(space_slot)) {
        ++counted_spaces;
        const auto &space = spaces[space_slot];
        if (space.owner_id != 0) expected_spaces_by_owner[space.owner_id].push_back(space_slot);
        std::uint32_t counted_space_items = 0;
        for (Slot item_slot = space.item_head; item_slot != kNoSlot; item_slot = world.next_space_item(item_slot)) {
            ++counted_space_items;
        }
        if (counted_space_items != space.item_count) throw std::logic_error("Space item count mismatch.");
        if (space.empty_count + space.item_count != config.spaces.entries[space.active_def].enabled_cells.size())
            throw std::logic_error("Space empty count mismatch.");
    }
    if (counted_spaces != spaces.count())
        throw std::logic_error("Space count mismatch.");
    if (expected_spaces_by_owner.size() != spaces.inventory_owner_count())
        throw std::logic_error("Owned space index owner count mismatch.");
    for (const auto &[owner_id, expected_space_slots] : expected_spaces_by_owner) {
        std::size_t owner_space_index = 0;
        for (Slot space_slot = spaces.first_owned(owner_id); space_slot != kNoSlot;
             space_slot = spaces.next_owned(space_slot)) {
            if (owner_space_index >= expected_space_slots.size() || expected_space_slots[owner_space_index] != space_slot)
                throw std::logic_error("Owned space index order mismatch.");
            ++owner_space_index;
        }
        if (owner_space_index != expected_space_slots.size())
            throw std::logic_error("Owned space index length mismatch.");
    }
}

}
