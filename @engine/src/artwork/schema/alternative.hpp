#pragma once

#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::artwork {

/*
 * One conditional Material for an Item. Compilation binds the authored
 * Condition to the same Item's definition so selection can use its index.
 */
struct Alternative {
    /* Index of the Condition evaluated against the live Item. */
    neon::DefIdx condition_index = neon::kNoDef;

    /* Material projected when this alternative wins. */
    serakki::uid::Uid material_uid = 0;
};

}
