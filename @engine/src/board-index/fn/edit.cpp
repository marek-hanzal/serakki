#include "board-index/fn/edit.hpp"

#include "board-location/schema/location.hpp"
#include "definition/schema/index.hpp"
#include "item/schema/items.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"

#include <cstddef>
#include <cstdint>
#include <utility>
#include <vector>

namespace serakki::board::index {

    using serakki::definition::kNoIndex;
    using serakki::slot::kNoSlot;
    using slot::Slot;

    void insert(space::Spaces &spaces, const item::Items &items, const space::Catalog &catalog, Slot item_slot) {
        const Slot space_slot = items.space_slots[item_slot];
        if (space_slot == kNoSlot) {
            return;
        }
        auto &board = spaces.rows[space_slot];
        const auto &location = items.locations[item_slot];
        if (location.x < board.width && location.y < board.height) {
            const std::size_t cell = static_cast<std::size_t>(location.y) * board.width + location.x;
            board.cells[cell] = item_slot;
            board.cell_defs[cell] = items.definitions[item_slot];
            const std::uint64_t bit = std::uint64_t{1} << location.x;
            if ((board.occupied_rows[location.y] & bit) == 0) {
                board.occupied_rows[location.y] |= bit;
                if (catalog.entries[board.active_def].enabled_rows[location.y] & bit) {
                    --board.empty_count;
                }
            }
        }
    }

    void erase(space::Spaces &spaces, const item::Items &items, const space::Catalog &catalog, Slot item_slot) {
        const Slot space_slot = items.space_slots[item_slot];
        if (space_slot == kNoSlot) {
            return;
        }
        auto &board = spaces.rows[space_slot];
        const auto &location = items.locations[item_slot];
        if (location.x < board.width && location.y < board.height) {
            const std::size_t cell = static_cast<std::size_t>(location.y) * board.width + location.x;
            if (board.cells[cell] == item_slot) {
                board.cells[cell] = kNoSlot;
                board.cell_defs[cell] = kNoIndex;
                const std::uint64_t bit = std::uint64_t{1} << location.x;
                board.occupied_rows[location.y] &= ~bit;
                if (catalog.entries[board.active_def].enabled_rows[location.y] & bit) {
                    ++board.empty_count;
                }
            }
        }
    }

    void rebuild(space::Spaces &spaces, const item::Items &items, const space::Catalog &catalog, Slot space_slot) {
        auto &board = spaces.rows[space_slot];
        const auto &definition = catalog.entries[board.active_def];
        board.width = definition.width;
        board.height = definition.height;
        board.occupied_rows.fill(0);
        const std::size_t cell_count = static_cast<std::size_t>(definition.width) * definition.height;
        board.cells.assign(cell_count, kNoSlot);
        board.cell_defs.assign(cell_count, kNoIndex);
        board.empty_count = static_cast<std::uint32_t>(definition.enabled_cells.size());
        for (Slot item_slot = board.item_head; item_slot != kNoSlot; item_slot = items.next_in_space[item_slot]) {
            insert(spaces, items, catalog, item_slot);
        }
    }

    void swap(
        space::Spaces &spaces,
        item::Items &items,
        const space::Catalog &catalog,
        Slot first_slot,
        Slot second_slot
    ) {
        erase(spaces, items, catalog, first_slot);
        erase(spaces, items, catalog, second_slot);
        std::swap(items.locations[first_slot], items.locations[second_slot]);
        insert(spaces, items, catalog, first_slot);
        insert(spaces, items, catalog, second_slot);
    }

} // namespace serakki::board::index
