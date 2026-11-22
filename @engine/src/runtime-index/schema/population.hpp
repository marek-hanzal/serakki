#pragma once

#include "runtime/schema/live_count.hpp"

#include <vector>

namespace serakki::runtime::index {

/*
 * World-wide populations indexed by compiled Item and Group definitions.
 * Board index writers maintain these totals together with each Space's.
 */
struct Population {
    std::vector<LiveCount> by_item;
    std::vector<LiveCount> by_group;
};

}
