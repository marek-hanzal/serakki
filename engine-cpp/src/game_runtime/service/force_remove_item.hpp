#pragma once

#include "game_runtime/service/runtime_draft.hpp"
#include "outcome/type/outcome_result.hpp"

namespace serakki {
[[nodiscard]] OutcomeStatus force_remove_item(RuntimeDraft &draft, const IdentityText &owner_id,
                                              std::optional<RuntimeItem> replacement,
                                              const GameConfig &config);
} // namespace serakki
