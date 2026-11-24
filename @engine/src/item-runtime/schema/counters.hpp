#pragma once

#include "counter-runtime/schema/counter_runtime.hpp"
#include "vector/schema/vector.hpp"

namespace serakki::item::runtime {

    /* Counter values for one Item. Up to two values fit without allocation. */
    using Counters = serakki::vector::Vector<serakki::counter::runtime::CounterRuntime, 2>;

} // namespace serakki::item::runtime
