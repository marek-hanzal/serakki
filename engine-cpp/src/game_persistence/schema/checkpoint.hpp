#pragma once

#include "game_runtime/service/runtime_state.hpp"

#include <cstdint>

namespace serakki {

struct Checkpoint {
    std::uint64_t sequence = 0;
    RuntimeState state;
};

} // namespace serakki
