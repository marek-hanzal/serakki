#pragma once

#include <cstddef>

namespace serakki::presentation::fact {

    /*
     * Maximum pending facts across commands. The Session reserves this much
     * storage so applying an admitted delta needs no further allocation.
     */
    inline constexpr std::size_t kLimit = 128;

} // namespace serakki::presentation::fact
