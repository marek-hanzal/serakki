#pragma once

#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::item {
    struct Catalog;
    struct Items;
} // namespace serakki::item

namespace serakki::item {

    /* Reads the authored UID of a live Item's compiled definition. */
    [[nodiscard]] serakki::uid::Uid definition_uid(
        const serakki::item::Items &items,
        const serakki::item::Catalog &catalog,
        serakki::slot::Slot item_slot
    ) noexcept;

} // namespace serakki::item
