#pragma once

#include "game_random/service/seeded_random.hpp"
#include "game_runtime/service/runtime_state.hpp"

#include <cstdint>

namespace serakki {

struct Checkpoint {
    std::uint64_t sequence = 0;
    RuntimeState state;
    RuntimeId identity_cursor = 0;
    SeededRandom::Words random{};
};

} // namespace serakki
