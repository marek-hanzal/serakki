#pragma once

#include "game_runtime/service/runtime_draft.hpp"
#include "runtime_identity/service/runtime_identity.hpp"

namespace serakki {
class GameConfig;
[[nodiscard]] RuntimeItem spawn_cheat_item(RuntimeDraft &draft, std::string_view item_uid,
                                           const std::optional<BoardLocation> &origin, bool enabled,
                                           const GameConfig &config, RuntimeIdentity &identity);
} // namespace serakki
