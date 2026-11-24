#pragma once

#include "uid/schema/uid.hpp"

#include <vector>

namespace serakki::group {

    /*
     * The project-wide Group definitions admitted at Construct. Selectors and
     * population indexes share the same Group indices as Item membership.
     */
    struct Catalog {
        /* Authored UIDs in declaration order. Each position is a membership bit. */
        std::vector<uid::Uid> uids;
    };

} // namespace serakki::group
