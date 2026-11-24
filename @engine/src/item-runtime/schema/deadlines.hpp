#pragma once

#include "time/schema/milliseconds.hpp"
#include "vector/schema/vector.hpp"

namespace serakki::item::runtime {

    /* Next Interval deadlines in the Item definition's receipt order. */
    using Deadlines = serakki::vector::Vector<serakki::time::Milliseconds, 2>;

} // namespace serakki::item::runtime
