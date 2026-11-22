#pragma once

#include "kernel/small_vec.hpp"
#include "time/schema/milliseconds.hpp"

namespace serakki::item::runtime {

/* Next Interval deadlines in the Item definition's receipt order. */
using Deadlines = neon::SmallVec<serakki::time::Milliseconds, 2>;

}
