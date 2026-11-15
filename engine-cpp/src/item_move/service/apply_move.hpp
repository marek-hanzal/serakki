#pragma once

#include "game_random/service/seeded_random.hpp"
#include "outcome/type/outcome_result.hpp"
#include "outcome/type/prepared_table.hpp"

namespace serakki {
class RuntimeDraft;
class RuntimeIdAllocator;
class MaterialAllocationScratch;
class MovePathScratch;

[[nodiscard]] OutcomeStatus apply_move(RuntimeDraft &draft, const ResolvedMove &movement,
                                       const RuntimeState &facts, const GameConfig &config,
                                       RuntimeIdAllocator &identity, ConditionEvaluator &conditions,
                                       MaterialAllocationScratch &materials, MovePathScratch &moves,
                                       SeededRandom &random, std::uint16_t &remaining_moves,
                                       EngineProfile *profile = nullptr, std::uint64_t tick = 0);
} // namespace serakki
