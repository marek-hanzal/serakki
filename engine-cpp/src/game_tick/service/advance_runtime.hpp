#pragma once

#include "outcome/service/execute_table.hpp"

namespace serakki {
void replay_steps(RuntimeDraft &draft, std::uint64_t steps, const GameConfig &config,
                  RuntimeIdentity &identity, ConditionEvaluator &conditions,
                  MaterialAllocationScratch &materials, MovePathScratch &moves,
                  EngineProfile *profile = nullptr, std::uint64_t *tick_counter = nullptr);
} // namespace serakki
