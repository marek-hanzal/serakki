#pragma once

#include "outcome/service/execute_table.hpp"

namespace serakki {
class SeededRandom;
// Interval clock consumption lives in the parent. Only accepted effects join it;
// rejected effects keep no facts or local entropy, while external IDs stay issued.
void attempt_outcome_plan(RuntimeDraft &draft, ItemHandle owner, const OutcomeProgram &program,
                          Symbol available, const GameConfig &config, RuntimeIdAllocator &identity,
                          ConditionEvaluator &conditions, MaterialAllocationScratch &materials,
                          MovePathScratch &moves, SeededRandom &random,
                          EngineProfile *profile = nullptr, std::uint64_t tick = 0);
} // namespace serakki
