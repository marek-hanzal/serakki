#pragma once

#include "game_persistence/service/write_state.hpp"
#include "game_runtime/service/runtime_draft.hpp"
#include "item_interaction/schema/item_reference.hpp"

namespace serakki {
[[nodiscard]] std::shared_ptr<const CapturedItem>
remove_cheat_item(RuntimeDraft &draft, const ItemCommandReference &reference,
                  const GameConfig &config, bool enabled);
} // namespace serakki
