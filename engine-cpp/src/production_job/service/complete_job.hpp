#pragma once

#include "outcome/service/execute_table.hpp"

namespace serakki {
// Expected rejection retains the exact paid ready Job. Fatal admission failures
// propagate to the enclosing Tick and roll back all earlier work in that call.
[[nodiscard]] OutcomeStatus complete_job(RuntimeDraft &draft, RuntimeJob job,
                                         const GameConfig &config, RuntimeIdentity &identity,
                                         ConditionEvaluator &conditions,
                                         MaterialAllocationScratch &materials,
                                         MovePathScratch &moves, EngineProfile *profile = nullptr,
                                         std::uint64_t tick = 0);
} // namespace serakki
