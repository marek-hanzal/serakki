#pragma once

#include "space-address/schema/entry.hpp"

#include <cstddef>
#include <vector>

namespace serakki::space::address {

    /*
     * Space lookup by owner and creating definition. The live Session maps
     * addresses to slots. State validation uses a temporary index to enforce
     * unique addresses before restore.
     */
    struct Index {
        /* Contiguous buckets. Power-of-two capacity lets probes wrap by masking. */
        std::vector<Entry> buckets;

        /* Occupied buckets. This count controls when insertion grows the table. */
        std::size_t count = 0;
    };

} // namespace serakki::space::address
