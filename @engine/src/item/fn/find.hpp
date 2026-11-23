#pragma once

#include "item/schema/catalog.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::item {

/*
 * Resolves an authored or saved Item UID to its compiled definition index.
 * Returns kNoDef when the UID has no definition in this project.
 */
[[nodiscard]] inline neon::DefIdx find(const Catalog &catalog, uid::Uid item_uid) noexcept {
    const auto *index = catalog.by_uid.find(item_uid);
    return index ? *index : neon::kNoDef;
}

}
