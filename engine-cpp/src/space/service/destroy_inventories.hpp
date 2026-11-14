#pragma once

#include "game_persistence/service/write_state.hpp"
#include "game_runtime/service/runtime_draft.hpp"

#include <span>

namespace serakki {
struct InventoryDestruction {
    explicit InventoryDestruction(std::pmr::memory_resource *memory) : removed(memory) {}
    std::pmr::vector<std::shared_ptr<const CapturedItem>> removed;
    std::optional<CurrentSpaceChanged> evacuation;
};
// Only exact root owners' room trees retire. Interior work is discarded silently;
// their caller decides terminal fact order and any root cancellation receipts.
[[nodiscard]] InventoryDestruction
destroy_inventories(RuntimeDraft &draft, std::span<const std::shared_ptr<const CapturedItem>> roots,
                    const GameConfig &config);
} // namespace serakki
