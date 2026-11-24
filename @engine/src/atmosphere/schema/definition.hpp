#pragma once

#include "atmosphere/schema/phase.hpp"
#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::atmosphere {

    /*
     * Compiled Atmosphere shared by Spaces that use it as a default or an
     * override. The phase table lets Conditions compare the active phase
     * against the exact index bound during Construct.
     */
    struct Definition {
        /* Authored identity referenced by Spaces, Outcomes and Conditions. */
        serakki::uid::Uid uid = 0;

        /* Daily phase starts in time order, matching the indices used by Conditions. */
        std::vector<Phase> phases;
    };

} // namespace serakki::atmosphere
