#pragma once

#include "counter/schema/counter.hpp"
#include "engine_symbol/schema/symbol.hpp"

namespace serakki {

struct CounterReceipt {
    Symbol uid;
    CounterState state;
};

} // namespace serakki
