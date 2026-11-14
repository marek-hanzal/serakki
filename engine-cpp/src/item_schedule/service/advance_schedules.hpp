#pragma once

#include "outcome/service/execute_table.hpp"

namespace serakki {
void advance_schedules(RuntimeDraft &draft, const RuntimeState &step_start,
                       const GameConfig &config, RuntimeIdentity &identity,
                       ConditionEvaluator &conditions, MaterialAllocationScratch &materials,
                       MovePathScratch &moves, EngineProfile *profile = nullptr,
                       std::uint64_t tick = 0);
} // namespace serakki
