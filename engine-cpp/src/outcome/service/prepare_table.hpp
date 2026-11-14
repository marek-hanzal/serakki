#pragma once

#include "condition/service/evaluate_condition.hpp"
#include "game_random/service/seeded_random.hpp"
#include "outcome/type/prepared_table.hpp"

namespace serakki {
class EngineProfile;
class GameConfig;

// Resolve every selected leaf and gameplay draw before any sibling mutation.
[[nodiscard]] PreparedTable prepare_table(const RuntimeState &facts, const TableContext &context,
                                          const OutcomeProgram &program, const GameConfig &config,
                                          ConditionEvaluator &conditions, SeededRandom &random,
                                          const std::shared_ptr<RuntimeMemory> &memory,
                                          EngineProfile *profile = nullptr, std::uint64_t tick = 0);

} // namespace serakki
