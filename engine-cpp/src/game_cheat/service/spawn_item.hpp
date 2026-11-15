#pragma once

#include "game_runtime/service/runtime_draft.hpp"
#include "runtime_id/service/runtime_id_allocator.hpp"

namespace serakki {
class GameConfig;
[[nodiscard]] RuntimeItem spawn_cheat_item(RuntimeDraft &draft, Symbol item_uid,
                                           const std::optional<BoardLocation> &origin, bool enabled,
                                           const GameConfig &config, RuntimeIdAllocator &identity);
} // namespace serakki
