#pragma once

#include "engine_symbol/schema/symbol.hpp"

#include <cstdint>

namespace serakki {

struct ScheduleReceipt {
    Symbol uid;
    std::uint64_t remaining_ms = 0;
    std::uint64_t pulse_sequence = 0;
    // All entries of one immutable map share this identity. Storage ranges and
    // equal values alone cannot distinguish a newborn map from a pinned cohort.
    std::uint64_t reference = 0;
};

} // namespace serakki
