#pragma once

#include "slot/schema/live_count.hpp"

#include <vector>

namespace serakki::population {

    /*
     * World-wide populations indexed by compiled Item and Group definitions.
     * Board index writers maintain these totals together with each Space's.
     */
    struct Population {
        std::vector<slot::LiveCount> by_item;
        std::vector<slot::LiveCount> by_group;
    };

} // namespace serakki::population
