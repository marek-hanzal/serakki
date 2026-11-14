#pragma once

#include "game_persistence/service/write_state.hpp"

namespace serakki {
// Terminal semantics settle while the operation is still unpublished. Later wire
// encoding may allocate, but cannot discover a missing removed definition.
[[nodiscard]] std::shared_ptr<const CapturedItem>
capture_terminal_item(const RuntimeItem &item, const RuntimeState &state, const GameConfig &config,
                      const std::shared_ptr<RuntimeMemory> &memory);
} // namespace serakki
