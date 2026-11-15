#pragma once

#include "game_runtime/service/runtime_draft.hpp"
#include "outcome/type/outcome_result.hpp"

namespace serakki {
[[nodiscard]] std::expected<bool, OutcomeFailure> cancel_job(RuntimeDraft &draft,
                                                             RuntimeId owner_id, RuntimeId job_id);
} // namespace serakki
