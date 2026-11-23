#pragma once

#include "flat-map/fn/find.hpp"
#include "kernel/types.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::recipe {

/*
 * Binds an authored Recipe reference for a specific Item definition.
 * Missing UIDs and Recipes owned by other Items return kNoDef.
 */
[[nodiscard]] inline neon::DefIdx find(
    const Catalog &catalog, neon::DefIdx owner_item, uid::Uid authored_uid
) noexcept {
    const auto *index = flat_map::find(catalog.by_uid, authored_uid);
    if (!index) return neon::kNoDef;
    return catalog.entries[*index].owner_item == owner_item ? *index : neon::kNoDef;
}

}
