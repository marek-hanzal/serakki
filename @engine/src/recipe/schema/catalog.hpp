#pragma once

#include "definition/schema/index.hpp"
#include "flat-map/schema/map.hpp"
#include "recipe/schema/recipe.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::recipe {

    /*
     * Recipe definitions shared by one compiled Config. Item definitions and
     * live Jobs carry dense indices. Commands and checkpoints carry authored UIDs.
     */
    struct Catalog {
        /* Definitions in registration order. An index stays valid as the catalog grows. */
        std::vector<Recipe> entries;

        /* Maps a project-wide Recipe UID to its index in entries. */
        serakki::flat_map::Map<uid::Uid, definition::Index> by_uid;
    };

} // namespace serakki::recipe
