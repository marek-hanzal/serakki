#pragma once

#include "item_interaction/schema/drop_command.hpp"
#include "item_interaction/schema/drop_result.hpp"
#include "outcome/type/outcome_result.hpp"

namespace serakki {
class SeededRandom;
class RuntimeDraft;
class RuntimeIdAllocator;
class MaterialAllocationScratch;
class MovePathScratch;
[[nodiscard]] DropResult drop_item(RuntimeDraft &draft, const DropCommand &command,
                                   const GameConfig &config, RuntimeIdAllocator &identity,
                                   ConditionEvaluator &conditions,
                                   MaterialAllocationScratch &materials, MovePathScratch &moves,
                                   SeededRandom &random, EngineProfile *profile = nullptr,
                                   std::uint64_t tick = 0);
} // namespace serakki
