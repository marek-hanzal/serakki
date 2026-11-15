#pragma once

#include "game_runtime/service/runtime_draft.hpp"
#include "outcome/type/outcome_result.hpp"
#include "runtime_id/service/runtime_id_allocator.hpp"

namespace serakki {
[[nodiscard]] OutcomeStatus apply_counter_change(RuntimeDraft &draft, ItemHandle handle,
                                                 Symbol counter_uid, CounterNumber delta,
                                                 const GameConfig &config,
                                                 RuntimeIdAllocator &identity);
} // namespace serakki
