#pragma once

#include "production_input/service/line_inputs.hpp"
#include "production_job/error/line_start_failure.hpp"
#include "runtime_identity/service/runtime_identity.hpp"

namespace serakki {
struct LineConditionContext {
    const RuntimeState &facts;
    const RuntimeState &subject_state;
    const RuntimeItem &subject;
    BoardLocation origin;
    const RuntimeState &context_state;
};
[[nodiscard]] std::expected<RuntimeJob, LineStartFailure>
start_line(RuntimeDraft &draft, const IdentityText &owner_id, std::string_view production_uid,
           const GameConfig &config, RuntimeIdentity &identity, ConditionEvaluator &conditions,
           MaterialAllocationScratch &materials, const LineConditionContext *context = nullptr,
           EngineProfile *profile = nullptr);
} // namespace serakki
