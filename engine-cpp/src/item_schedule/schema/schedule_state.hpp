#pragma once

#include "engine_symbol/schema/symbol.hpp"

#include <cstdint>

namespace serakki {

struct ScheduleReceipt {
    Symbol uid;
    std::uint64_t remaining_ms = 0;
    std::uint64_t pulse_sequence = 0;
};

} // namespace serakki
