#pragma once

#include "game_runtime/service/runtime_draft.hpp"

namespace serakki {

// Payload receipts already belong to this draft. Physical reuse never changes
// canonical append order, and no mutable reference can escape a versioned page.
[[nodiscard]] ItemHandle append_item(RuntimeDraft &draft, RuntimeItem item);
void write_item(RuntimeDraft &draft, ItemHandle handle, RuntimeItem item);
// Replace the one admitted numeric identity, retaining its physical generation.
// Incoming receipt ranges already belong to this draft; replaced ranges retire here.
void replace_item_payload(RuntimeDraft &draft, RuntimeItem item);
// Caller captures any required terminal receipt before retiring its owned ranges.
void retire_item(RuntimeDraft &draft, std::size_t ordinal);
void retire_item_identity(RuntimeDraft &draft, RuntimeId id);
void retire_items(RuntimeDraft &draft, const std::pmr::unordered_set<RuntimeId> &ids);

} // namespace serakki
