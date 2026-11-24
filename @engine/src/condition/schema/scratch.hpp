#pragma once

#include "condition/schema/group.hpp"

#include <vector>

namespace serakki::condition {

    /*
     * Reusable evaluation storage for one Session. Callers finish one Condition
     * before the next uses the stack. Capacity is reserved at initialization.
     */
    struct Scratch {
        /* Open boolean groups, ordered from the outermost group to the current one. */
        std::vector<Group> groups;
    };

} // namespace serakki::condition
