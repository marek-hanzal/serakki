#pragma once

#include "definition/schema/index.hpp"
#include "flat-map/schema/map.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::counter {

    /*
     * Counter definitions admitted for a project. Conditions and live Counter
     * entries share the indices assigned in authored order. Saves carry UIDs
     * and resolve those indices again during admission and restore.
     */
    struct Catalog {
        /* Authored Counter UID to its dense definition index. */
        serakki::flat_map::Map<uid::Uid, definition::Index> by_uid;
    };

} // namespace serakki::counter
