#pragma once

#include "game_runtime/schema/runtime_item.hpp"
#include "item_apply_receive/schema/interaction.hpp"

#include <optional>

namespace serakki {
class GameConfig;

// Config owns both pointers for the complete operation lifetime.
struct SelectedInteraction {
    const InteractionRule *rule = nullptr;
    InteractionHeader header;
    std::size_t index = 0;
};
[[nodiscard]] std::optional<SelectedInteraction>
select_interaction(const RuntimeItem &source, const RuntimeItem &target, const GameConfig &config);
} // namespace serakki
