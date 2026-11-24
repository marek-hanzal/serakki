#pragma once

#include "atmosphere/schema/definition.hpp"
#include "definition/schema/index.hpp"
#include "flat-map/schema/map.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::atmosphere {

    /*
     * Compiled project Atmospheres. Space defaults, overrides and Conditions
     * address entries by index. Authored references and saves use UIDs.
     */
    struct Catalog {
        /* Definitions in authored order, addressed by bound references. */
        std::vector<Definition> entries;

        /* Authored Atmosphere UID to its index in entries. */
        serakki::flat_map::Map<uid::Uid, definition::Index> by_uid;
    };

} // namespace serakki::atmosphere
