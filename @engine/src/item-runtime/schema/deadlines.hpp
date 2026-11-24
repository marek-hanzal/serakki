#pragma once

#include "vector/schema/vector.hpp"
#include "time/schema/milliseconds.hpp"

namespace serakki::item::runtime {

/* Next Interval deadlines in the Item definition's receipt order. */
using Deadlines = serakki::vector::Vector<serakki::time::Milliseconds, 2>;

}
