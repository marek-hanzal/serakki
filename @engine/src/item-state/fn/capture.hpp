#pragma once

#include "item-state/schema/item_state.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::item {
    struct Catalog;
    struct Items;
} // namespace serakki::item

namespace serakki::session {
    struct Header;
}

namespace serakki::item::state {

    /* Captures values by slot. Include the hold for live inspection and retirement records. */
    [[nodiscard]] serakki::item::state::ItemState capture(
        const serakki::item::Items &items,
        const serakki::item::Catalog &catalog,
        const serakki::session::Header &header,
        serakki::slot::Slot item_slot,
        bool include_hold = true
    );

} // namespace serakki::item::state
