#pragma once

#include "engine_symbol/schema/symbol.hpp"
#include "runtime_id/schema/runtime_id.hpp"

#include <cstdint>

namespace serakki {

struct RuntimeJob {
    RuntimeId id{};
    RuntimeId owner_item_id{};
    Symbol production_uid;
    std::uint64_t duration_ms = 0;
    std::uint64_t remaining_ms = 0;
};

} // namespace serakki
