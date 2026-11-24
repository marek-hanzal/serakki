#pragma once

#include "definition/schema/index.hpp"
#include "flat-map/schema/map.hpp"
#include "item/schema/definition.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::item {

    /*
     * Project Item definitions and their dense indices. Construct registers
     * every UID before Space layouts and Conditions can bind references.
     */
    struct Catalog {
        /* Definitions in declaration order. Later phases fill the same slots. */
        std::vector<Definition> entries;

        /* Authored Item UID to its index in entries. */
        serakki::flat_map::Map<uid::Uid, definition::Index> by_uid;
    };

} // namespace serakki::item
