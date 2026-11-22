#pragma once

#include "counter-runtime/schema/counter_runtime.hpp"
#include "kernel/small_vec.hpp"

namespace serakki::item::runtime {

/* Counter values for one Item. Up to two values fit without allocation. */
using Counters = neon::SmallVec<serakki::counter::runtime::CounterRuntime, 2>;

}
