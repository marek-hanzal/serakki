#include "item/fn/definition_uid.hpp"

#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::item {

    using serakki::slot::Slot;

    serakki::uid::Uid definition_uid(
        const serakki::item::Items &items,
        const serakki::item::Catalog &catalog,
        serakki::slot::Slot item_slot
    ) noexcept {
        return catalog.entries[items.definitions[item_slot]].uid;
    }

} // namespace serakki::item
