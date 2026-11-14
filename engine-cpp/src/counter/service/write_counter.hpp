#pragma once

#include "counter/schema/counter.hpp"

namespace serakki {
class JsonOutput;
void append_counter(JsonOutput &output, const CounterState &state);
} // namespace serakki
