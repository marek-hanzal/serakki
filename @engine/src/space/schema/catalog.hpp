#pragma once

#include "flat-map/schema/map.hpp"
#include "kernel/types.hpp"
#include "space/schema/definition.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::space {

/*
 * Project Space definitions and their dense indices. Construct registers
 * every UID before Start, layouts and Conditions bind references.
 */
struct Catalog {
    /* Definitions in declaration order. The layout pass fills these slots. */
    std::vector<Definition> entries;

    /* Authored Space UID to its index in entries. */
    serakki::flat_map::Map<uid::Uid, neon::DefIdx> by_uid;
};

}
