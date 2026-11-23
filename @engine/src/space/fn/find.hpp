#pragma once

#include "identity/schema/identity.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"
#include "space/schema/catalog.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::space {

struct Spaces;

/*
 * Resolves an authored or saved Space UID to its compiled definition index.
 * Returns kNoDef when the UID has no definition in this project.
 */
[[nodiscard]] inline neon::DefIdx find(const Catalog &catalog, uid::Uid space_uid) noexcept {
    const auto *index = catalog.by_uid.find(space_uid);
    return index ? *index : neon::kNoDef;
}

/*
 * Resolves the issued identity of an initialized Space to its live Slot.
 * Returns kNoSlot when the Space is absent at the current undo cursor.
 */
[[nodiscard]] slot::Slot find(const Spaces &spaces, identity::Identity space_id) noexcept;

/* Returns the owner's first initialized Inventory, or kNoSlot if there are none. */
[[nodiscard]] slot::Slot first_owned(const Spaces &spaces, identity::Identity owner_id) noexcept;

}
