#pragma once

#include "condition/schema/condition_program.hpp"
#include <nlohmann/json.hpp>

namespace serakki {
class GameConfig;

// Static failure is ordered admission data. Compilation cannot move a later error
// before an earlier live-context check at evaluation time.
[[nodiscard]] ConditionProgram compile_condition(const nlohmann::ordered_json &source,
                                                 const GameConfig &config,
                                                 std::pmr::memory_resource *memory);
} // namespace serakki
