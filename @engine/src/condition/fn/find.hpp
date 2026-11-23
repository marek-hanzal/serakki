#pragma once

#include "condition/schema/catalog.hpp"
#include "condition/schema/program.hpp"
#include "flat-map/fn/find.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::condition {

/*
 * Resolves an authored UID for Outcome references that are checked during
 * selection. A missing UID returns kNoDef so selection can handle it.
 */
[[nodiscard]] inline neon::DefIdx find(const Catalog &catalog, uid::Uid condition_uid) noexcept {
    const auto *index = flat_map::find(catalog.by_uid, condition_uid);
    return index ? *index : neon::kNoDef;
}

/*
 * Resolves a gate that must belong to the authoring Item. A missing UID
 * or a program owned by another Item returns kNoDef.
 */
[[nodiscard]] inline neon::DefIdx find(
    const Catalog &catalog, neon::DefIdx owner_item, uid::Uid condition_uid
) noexcept {
    const auto index = find(catalog, condition_uid);
    if (index == neon::kNoDef || catalog.programs[index].owner_item != owner_item) return neon::kNoDef;
    return index;
}

}
