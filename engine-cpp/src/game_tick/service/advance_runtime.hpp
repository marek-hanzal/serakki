#pragma once

#include "outcome/service/execute_table.hpp"

namespace serakki {
class SeededRandom;
void replay_steps(RuntimeDraft &draft, std::uint64_t steps, const GameConfig &config,
                  RuntimeIdAllocator &identity, ConditionEvaluator &conditions,
                  MaterialAllocationScratch &materials, MovePathScratch &moves,
                  SeededRandom &random, EngineProfile *profile = nullptr,
                  std::uint64_t *tick_counter = nullptr);
} // namespace serakki
