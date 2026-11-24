#pragma once

#include "flat-map/fn/find.hpp"
#include "definition/schema/index.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::recipe {

/*
 * Binds an authored Recipe reference for a specific Item definition.
 * Missing UIDs and Recipes owned by other Items return kNoIndex.
 */
[[nodiscard]] inline definition::Index find(
    const Catalog &catalog, definition::Index owner_item, uid::Uid authored_uid
) noexcept {
    const auto *index = flat_map::find(catalog.by_uid, authored_uid);
    if (!index) return definition::kNoIndex;
    return catalog.entries[*index].owner_item == owner_item ? *index : definition::kNoIndex;
}

}
