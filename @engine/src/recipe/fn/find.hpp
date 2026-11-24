#pragma once

#include "definition/schema/index.hpp"
#include "flat-map/fn/find.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::recipe {

    /* Resolves a project-wide Recipe UID after the catalog has registered all Items' lines. */
    [[nodiscard]] inline definition::Index find(const Catalog &catalog, uid::Uid authored_uid) noexcept {
        const auto *index = flat_map::find(catalog.by_uid, authored_uid);
        return index ? *index : definition::kNoIndex;
    }

    /*
     * Binds an authored Recipe reference for a specific Item definition.
     * Missing UIDs and Recipes owned by other Items return kNoIndex.
     */
    [[nodiscard]] inline definition::Index find(
        const Catalog &catalog,
        definition::Index owner_item,
        uid::Uid authored_uid
    ) noexcept {
        const auto index = find(catalog, authored_uid);
        if (index == definition::kNoIndex) {
            return index;
        }
        return catalog.entries[index].owner_item == owner_item ? index : definition::kNoIndex;
    }

} // namespace serakki::recipe
