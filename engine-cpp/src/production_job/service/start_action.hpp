#pragma once

#include "item_interaction/schema/item_reference.hpp"
#include "production_job/service/start_line.hpp"

namespace serakki {
[[nodiscard]] std::expected<RuntimeJob, LineStartFailure>
start_action(RuntimeDraft &draft, const BoardItemReference &reference, const GameConfig &config,
             RuntimeIdAllocator &identity, ConditionEvaluator &conditions,
             MaterialAllocationScratch &materials, EngineProfile *profile = nullptr);
} // namespace serakki
