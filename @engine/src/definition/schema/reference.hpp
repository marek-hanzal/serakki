#pragma once

#include "definition/schema/index.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::definition {

    /*
     * Pairs an authored UID with its lookup result in the compiled catalog.
     * Keeping both lets execution use a dense index and lets validation or
     * diagnostics report the original UID when the reference cannot bind.
     */
    struct Reference {
        /*
         * Authored identity used for diagnostics and projection. Zero represents
         * an omitted reference.
         */
        uid::Uid uid = 0;

        /*
         * Position in the referenced catalog. An omitted or unresolved
         * reference carries kNoIndex.
         */
        Index index = kNoIndex;

        friend constexpr bool operator==(Reference, Reference) noexcept = default;
    };

} // namespace serakki::definition
