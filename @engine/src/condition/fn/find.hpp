#pragma once

#include "condition/schema/catalog.hpp"
#include "condition/schema/program.hpp"
#include "flat-map/fn/find.hpp"
#include "definition/schema/index.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::condition {

/*
 * Resolves an authored UID for Outcome references that are checked during
 * selection. A missing UID returns kNoIndex so selection can handle it.
 */
[[nodiscard]] inline definition::Index find(const Catalog &catalog, uid::Uid condition_uid) noexcept {
    const auto *index = flat_map::find(catalog.by_uid, condition_uid);
    return index ? *index : definition::kNoIndex;
}

/*
 * Resolves a gate that must belong to the authoring Item. A missing UID
 * or a program owned by another Item returns kNoIndex.
 */
[[nodiscard]] inline definition::Index find(
    const Catalog &catalog, definition::Index owner_item, uid::Uid condition_uid
) noexcept {
    const auto index = find(catalog, condition_uid);
    if (index == definition::kNoIndex || catalog.programs[index].owner_item != owner_item) return definition::kNoIndex;
    return index;
}

}
