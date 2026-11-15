#pragma once

#include "outcome/service/execute_table.hpp"

namespace serakki {
class SeededRandom;
void advance_schedules(RuntimeDraft &draft, const RuntimeState &step_start,
                       const GameConfig &config, RuntimeIdAllocator &identity,
                       ConditionEvaluator &conditions, MaterialAllocationScratch &materials,
                       MovePathScratch &moves, SeededRandom &random,
                       EngineProfile *profile = nullptr, std::uint64_t tick = 0);
} // namespace serakki
