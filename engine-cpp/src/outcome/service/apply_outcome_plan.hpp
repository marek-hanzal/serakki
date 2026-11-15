#pragma once

#include "outcome/service/execute_table.hpp"

namespace serakki {
// Ordinary Item plans share their author, captured Self and both physical origins.
// Specialized interaction contexts use prepare_table/execute_table directly.
[[nodiscard]] OutcomeStatus
apply_outcome_plan(RuntimeDraft &draft, const RuntimeState &facts, const RuntimeItem &owner,
                   const OutcomeProgram &program, const GameConfig &config,
                   RuntimeIdAllocator &identity, ConditionEvaluator &conditions,
                   MaterialAllocationScratch &materials, MovePathScratch &moves,
                   SeededRandom &random, EngineProfile *profile = nullptr, std::uint64_t tick = 0);
} // namespace serakki
