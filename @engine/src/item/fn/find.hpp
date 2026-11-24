#pragma once

#include "definition/schema/index.hpp"
#include "flat-map/fn/find.hpp"
#include "identity/schema/identity.hpp"
#include "item/schema/catalog.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::item {

    struct Items;

    /*
     * Resolves an authored or saved Item UID to its compiled definition index.
     * Returns kNoIndex when the UID has no definition in this project.
     */
    [[nodiscard]] inline definition::Index find(const Catalog &catalog, uid::Uid item_uid) noexcept {
        const auto *index = flat_map::find(catalog.by_uid, item_uid);
        return index ? *index : definition::kNoIndex;
    }

    /*
     * Resolves an issued Item identity at the current undo cursor.
     * Returns kNoSlot when the Item has not been created or is retired.
     */
    [[nodiscard]] slot::Slot find(const Items &items, identity::Identity item_id) noexcept;

} // namespace serakki::item
