#include "session-index/fn/validate.hpp"

#include "board-location/schema/location.hpp"
#include "board/fn/occupant.hpp"
#include "config/schema/config.hpp"
#include "flat-map/schema/map.hpp"
#include "identity/schema/identity.hpp"
#include "item/schema/items.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "slot/schema/slot_vector.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/fn/find.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/inventory_list.hpp"
#include "space/schema/spaces.hpp"

#include <cstddef>
#include <cstdint>
#include <memory>
#include <stdexcept>
#include <unordered_map>
#include <utility>
#include <vector>

namespace serakki::session::index {

    using serakki::identity::Identity;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;
    using serakki::slot::SlotVector;

    void validate(const serakki::session::Session &session) {
        const auto &config = *session.config;
        const auto &spaces = session.spaces;
        const auto &items = session.items;
        std::uint32_t counted_items = 0;
        for (Slot item_slot = items.head; item_slot != kNoSlot; item_slot = items.next_in_order[item_slot]) {
            ++counted_items;
            const auto location = items.locations[item_slot];
            const Slot space_slot = serakki::space::find(spaces, location.space);
            if (space_slot == kNoSlot || items.space_slots[item_slot] != space_slot) {
                throw std::logic_error("Item space slot mismatch.");
            }
            if (serakki::board::occupant(spaces.rows[space_slot], location.x, location.y) != item_slot) {
                throw std::logic_error("Grid occupant index mismatch.");
            }
        }
        if (counted_items != items.live_count) {
            throw std::logic_error("Live item count mismatch.");
        }
        std::uint32_t counted_spaces = 0;
        std::unordered_map<Identity, SlotVector> expected_spaces_by_owner;
        for (Slot space_slot = spaces.head; space_slot != kNoSlot; space_slot = spaces.rows[space_slot].next_space) {
            ++counted_spaces;
            const auto &space = spaces.rows[space_slot];
            if (space.owner_id != 0) {
                expected_spaces_by_owner[space.owner_id].push_back(space_slot);
            }
            std::uint32_t counted_space_items = 0;
            for (Slot item_slot = space.item_head; item_slot != kNoSlot;
                 item_slot = session.items.next_in_space[item_slot]) {
                ++counted_space_items;
            }
            if (counted_space_items != space.item_count) {
                throw std::logic_error("Space item count mismatch.");
            }
            if (space.empty_count + space.item_count != config.spaces.entries[space.active_def].enabled_cells.size()) {
                throw std::logic_error("Space empty count mismatch.");
            }
        }
        if (counted_spaces != spaces.live_count) {
            throw std::logic_error("Space count mismatch.");
        }
        if (expected_spaces_by_owner.size() != spaces.by_owner.entry_count) {
            throw std::logic_error("Owned space index owner count mismatch.");
        }
        for (const auto &[owner_id, expected_space_slots] : expected_spaces_by_owner) {
            std::size_t owner_space_index = 0;
            for (Slot space_slot = serakki::space::first_owned(spaces, owner_id); space_slot != kNoSlot;
                 space_slot = spaces.rows[space_slot].owner_next) {
                if (owner_space_index >= expected_space_slots.size() ||
                    expected_space_slots[owner_space_index] != space_slot) {
                    throw std::logic_error("Owned space index order mismatch.");
                }
                ++owner_space_index;
            }
            if (owner_space_index != expected_space_slots.size()) {
                throw std::logic_error("Owned space index length mismatch.");
            }
        }
    }

} // namespace serakki::session::index
