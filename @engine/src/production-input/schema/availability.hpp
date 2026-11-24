#pragma once

#include <cstdint>

namespace serakki::production::input {

    /*
     * Read-only readiness for one material input. Counts account for the
     * Items assigned to other inputs of the same Recipe.
     */
    struct Availability {
        /*
         * Number of Items assigned toward this input's quantity.
         */
        std::uint64_t available = 0;

        /*
         * Items still needed to fill its required quantity.
         */
        std::uint64_t missing = 0;

        /*
         * The input has a complete share of the disjoint selection.
         */
        bool ready = false;
    };

} // namespace serakki::production::input
