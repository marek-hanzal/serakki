#pragma once

#include "game_config/schema/game_config.hpp"
#include "game_runtime/service/runtime_draft.hpp"
#include "runtime_identity/service/runtime_identity.hpp"

namespace serakki {
[[nodiscard]] RuntimeState from_config(const GameConfig &config,
                                       const std::shared_ptr<RuntimeMemory> &memory,
                                       std::shared_ptr<SymbolTable> symbols);
void start_game(RuntimeDraft &draft, const GameConfig &config, RuntimeIdentity &identity);
} // namespace serakki
