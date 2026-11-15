#pragma once

#include "condition/service/evaluate_condition.hpp"
#include "game_random/service/seeded_random.hpp"
#include "game_runtime/service/runtime_draft.hpp"
#include "item_move/fn/read_move_path.hpp"
#include "outcome/type/outcome_result.hpp"
#include "outcome/type/prepared_table.hpp"
#include "production_input/fn/allocate_materials.hpp"
#include "runtime_id/service/runtime_id_allocator.hpp"

namespace serakki {
[[nodiscard]] OutcomeStatus execute_table(RuntimeDraft &draft, const PreparedTable &table,
                                          const GameConfig &config, RuntimeIdAllocator &identity,
                                          ConditionEvaluator &conditions,
                                          MaterialAllocationScratch &materials,
                                          MovePathScratch &moves, SeededRandom &random,
                                          EngineProfile *profile = nullptr, std::uint64_t tick = 0);
} // namespace serakki
