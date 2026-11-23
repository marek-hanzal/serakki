#pragma once

#include <cstdint>

namespace neon {

/*
 * The contiguous entries owned by one compiled rule or program in a shared
 * table. Offsets stay valid as the table grows during compilation.
 */
struct Slice {
    /* Index of the first entry in the table. */
    std::uint32_t begin = 0;

    /* Number of entries in this program's portion of the table. */
    std::uint32_t count = 0;
};

}
