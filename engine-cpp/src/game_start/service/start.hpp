#pragma once

#include "game_config/schema/game_config.hpp"
#include "game_runtime/service/runtime_draft.hpp"
#include "runtime_id/service/runtime_id_allocator.hpp"

namespace serakki {
[[nodiscard]] RuntimeState from_config(std::shared_ptr<const GameConfig> config,
                                       const std::shared_ptr<RuntimeMemory> &memory);
void start_game(RuntimeDraft &draft, const GameConfig &config, RuntimeIdAllocator &identity);
} // namespace serakki
