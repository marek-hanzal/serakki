#pragma once

#include "game_runtime/service/runtime_draft.hpp"
#include "runtime_identity/service/runtime_identity.hpp"

namespace serakki {
class GameConfig;

// Creates payload/receipts in the unpublished draft without appending population
// or initializing owned rooms. ID precedes definition admission, then revision.
[[nodiscard]] RuntimeItem create_runtime_item(RuntimeDraft &draft, Symbol item_uid,
                                              BoardLocation location, const GameConfig &config,
                                              RuntimeIdentity &identity);
} // namespace serakki
