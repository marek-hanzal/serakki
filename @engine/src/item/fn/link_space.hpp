#pragma once

#include "slot/schema/slot.hpp"

namespace serakki::item {
    struct Items;
}

namespace serakki::space {
    struct Spaces;
}

namespace serakki::item {

    /* Links an Item between its Board neighbors in insertion order. */
    void link_space(
        serakki::item::Items &items,
        serakki::space::Spaces &spaces,
        serakki::slot::Slot item_slot,
        serakki::slot::Slot space_slot,
        serakki::slot::Slot prev,
        serakki::slot::Slot next
    );

    /* Removes an Item from the traversal list of its current Board. */
    void unlink_space(serakki::item::Items &items, serakki::space::Spaces &spaces, serakki::slot::Slot item_slot);

} // namespace serakki::item
