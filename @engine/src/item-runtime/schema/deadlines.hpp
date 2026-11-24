#pragma once

#include "time/schema/milliseconds.hpp"
#include "vector/schema/vector.hpp"

namespace serakki::item::runtime {

    /* Next deadline for each Interval on one Item, ordered by Interval UID. */
    using Deadlines = serakki::vector::Vector<serakki::time::Milliseconds, 2>;

} // namespace serakki::item::runtime
