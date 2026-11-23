#pragma once

#include "atmosphere/schema/phase.hpp"
#include "kernel/types.hpp"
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

    /* Dense position in Config's Atmosphere catalog. */
    neon::DefIdx index = neon::kNoDef;

    /* Daily phase starts in time order, matching the indices used by Conditions. */
    std::vector<Phase> phases;
};

}
