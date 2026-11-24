#pragma once

#include <cstddef>

namespace serakki::undo {

    /*
     * Number of entries preceding a view of the current command. Rewinding to
     * this mark makes a reader observe the values present at that point.
     */
    using Mark = std::size_t;

} // namespace serakki::undo
