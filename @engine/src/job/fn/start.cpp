#include "job/fn/start.hpp"

#include "condition/fn/evaluate.hpp"
#include "condition/fn/live.hpp"
#include "condition/schema/result.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "error/failure.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job-state/schema/job_state.hpp"
#include "kernel/types.hpp"
#include "production/fn/failure.hpp"
#include "production/fn/start.hpp"
#include "production/schema/start_refusal.hpp"
#include "runtime-item/schema/items.hpp"
#include "runtime-job/schema/jobs.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"

#include <expected>
#include <string>

namespace serakki::job {

state::JobState start(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::slot::Slot owner_slot,
    neon::DefIdx recipe_index,
    bool require_visible,
    serakki::condition::Scratch &conditions,
    serakki::production::input::Scratch &inputs
) {
    const auto context = serakki::condition::live(runtime, owner_slot);
    const auto &config = runtime.config();
    if (require_visible) {
        const auto visible_index = config.recipe(recipe_index).visible_idx;
        if (visible_index != neon::kNoDef && !serakki::condition::evaluate(visible_index, context, conditions).active)
            throw neon::Failure(neon::WireErrorCode::action_line_unavailable, "Action recipe is hidden.");
    }

    const auto started = serakki::production::start(
        runtime, records, owner_slot, recipe_index, context, conditions, inputs
    );
    if (!started) throw serakki::production::failure(started.error());

    const auto &job = runtime.jobs()[*started];
    return {
        .id = job.id,
        .owner = runtime.items().id(owner_slot),
        .recipe = config.recipe(job.recipe_idx).uid,
        .duration_ms = job.duration_ms,
        .remaining_ms = runtime.job_remaining_ms(*started),
    };
}

}
