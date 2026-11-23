#pragma once

#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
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
    neon::FlatMap<uid::Uid, neon::DefIdx> by_uid;
};

}
