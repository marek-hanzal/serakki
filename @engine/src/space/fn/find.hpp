#pragma once

#include "definition/schema/index.hpp"
#include "flat-map/fn/find.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"
#include "space/schema/catalog.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::space {

    struct Spaces;

    /*
     * Resolves an authored or saved Space UID to its compiled definition index.
     * Returns kNoIndex when the UID has no definition in this project.
     */
    [[nodiscard]] inline definition::Index find(const Catalog &catalog, uid::Uid space_uid) noexcept {
        const auto *index = flat_map::find(catalog.by_uid, space_uid);
        return index ? *index : definition::kNoIndex;
    }

    /*
     * Resolves the issued identity of an initialized Space to its live Slot.
     * Returns kNoSlot when the Space is absent at the current undo cursor.
     */
    [[nodiscard]] slot::Slot find(const Spaces &spaces, identity::Identity space_id) noexcept;

    /* Returns the owner's first initialized Inventory, or kNoSlot if there are none. */
    [[nodiscard]] slot::Slot first_owned(const Spaces &spaces, identity::Identity owner_id) noexcept;

} // namespace serakki::space
