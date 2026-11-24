#pragma once

#include "definition/schema/index.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::artwork {

    /*
     * One conditional Material for an Item. Compilation binds the authored
     * Condition to the same Item's definition so selection can use its index.
     */
    struct Alternative {
        /* Index of the Condition evaluated against the live Item. */
        definition::Index condition_index = definition::kNoIndex;

        /* Material projected when this alternative wins. */
        serakki::uid::Uid material_uid = 0;
    };

} // namespace serakki::artwork
