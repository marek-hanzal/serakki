#pragma once

#include "game_runtime/service/runtime_draft.hpp"

namespace serakki {

// Payload receipts already belong to this draft. Physical reuse never changes
// canonical append order, and no mutable reference can escape a versioned page.
[[nodiscard]] ItemHandle append_item(RuntimeDraft &draft, RuntimeItem item);
void write_item(RuntimeDraft &draft, ItemHandle handle, RuntimeItem item);
// Full-payload relocation maps every matching external identity in TS. Incoming
// ranges are borrowed from a matching live Item in this draft, never transferred
// new allocations. Aliases get independent ranges and keep their slot generation.
void write_item_aliases(RuntimeDraft &draft, RuntimeItem item);
// Caller captures any required terminal receipt before retiring its owned ranges.
void retire_item(RuntimeDraft &draft, std::size_t ordinal);

} // namespace serakki
