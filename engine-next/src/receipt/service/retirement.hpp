#pragma once

#include "receipt/service/receipt_arena.hpp"

#include <optional>

namespace serakki::next {
// Direct-root work abort precedes evacuation and terminal removals. Recursive
// work disappears silently; the caller owns any lifecycle settlement marker.
[[nodiscard]] std::optional<std::uint32_t> append_retired(ReceiptArena &receipts,
                                                          RetiredItems &&retired,
                                                          Identity root_job_owner = 0,
                                                          DefinitionId evacuated_definition = 0);
} // namespace serakki::next
