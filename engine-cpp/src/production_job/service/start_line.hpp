#pragma once

#include "production_input/service/line_inputs.hpp"
#include "production_job/error/line_start_failure.hpp"
#include "runtime_id/service/runtime_id_allocator.hpp"

namespace serakki {
struct LineConditionContext {
    const RuntimeState &facts;
    const RuntimeState &subject_state;
    const RuntimeItem &subject;
    BoardLocation origin;
    const RuntimeState &context_state;
};
[[nodiscard]] std::expected<RuntimeJob, LineStartFailure>
start_line(RuntimeDraft &draft, RuntimeId owner_id, Symbol production_uid, const GameConfig &config,
           RuntimeIdAllocator &identity, ConditionEvaluator &conditions,
           MaterialAllocationScratch &materials, const LineConditionContext *context = nullptr,
           EngineProfile *profile = nullptr);
} // namespace serakki
