#pragma once

#include "condition/service/evaluate_condition.hpp"
#include "game_runtime/error/engine_error.hpp"

namespace serakki {

[[nodiscard]] EngineError condition_error(const ConditionError &error, const GameConfig &config,
                                          const std::shared_ptr<RuntimeMemory> &memory);
[[nodiscard]] ConditionResult evaluate_runtime_condition(ConditionEvaluator &evaluator, Symbol uid,
                                                         const ConditionContext &context,
                                                         const GameConfig &config,
                                                         bool explain = false);

} // namespace serakki
