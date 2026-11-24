#pragma once

#include <cstdint>

namespace serakki::config {

    /*
     * A program's contiguous range in a shared Config table. Condition and
     * Outcome compilation append entries to these tables. Offsets remain
     * valid even when the underlying vectors move during compilation.
     */
    struct Slice {
        /* Index of the first entry in the table. */
        std::uint32_t begin = 0;

        /* Number of entries in this program's portion of the table. */
        std::uint32_t count = 0;
    };

} // namespace serakki::config
