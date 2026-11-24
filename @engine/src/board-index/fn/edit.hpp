#pragma once

#include "slot/schema/slot.hpp"

namespace serakki::item {
    struct Items;
}

namespace serakki::space {
    struct Catalog;
    struct Spaces;
} // namespace serakki::space

namespace serakki::board::index {

    /* Indexes the Item's current location and definition on its Board. */
    void insert(space::Spaces &spaces, const item::Items &items, const space::Catalog &catalog, slot::Slot item_slot);

    /* Clears the cell only if it still contains the Item at its current location. */
    void erase(space::Spaces &spaces, const item::Items &items, const space::Catalog &catalog, slot::Slot item_slot);

    /* Initializes the active layout and indexes the Items already linked to it. */
    void rebuild(space::Spaces &spaces, const item::Items &items, const space::Catalog &catalog, slot::Slot space_slot);

    /*
     * Swaps the locations and cell indexes of two admitted Items on the same Board.
     * The caller owns identity issuance and undo.
     */
    void swap(
        space::Spaces &spaces,
        item::Items &items,
        const space::Catalog &catalog,
        slot::Slot first_slot,
        slot::Slot second_slot
    );

} // namespace serakki::board::index
