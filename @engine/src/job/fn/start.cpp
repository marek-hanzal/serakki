#include "job/fn/start.hpp"

#include "condition/fn/evaluate.hpp"
#include "condition/fn/live.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/fn/find.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job-state/schema/job_state.hpp"
#include "kernel/types.hpp"
#include "production/fn/failure.hpp"
#include "production/fn/start.hpp"
#include "production/schema/start_refusal.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "job/schema/jobs.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"
#include "recipe/schema/recipe.hpp"

#include <expected>
#include <string>
#include <vector>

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
        const auto visible_index = config.recipes.entries[recipe_index].visible_idx;
        if (visible_index != neon::kNoDef && !serakki::condition::evaluate(visible_index, context, conditions).active)
            throw neon::Failure(neon::WireErrorCode::action_line_unavailable, "Action recipe is hidden.");
    }

    const auto started = serakki::production::start(
        runtime, records, owner_slot, recipe_index, context, conditions, inputs
    );
    if (!started) throw serakki::production::failure(started.error());

    const auto &job = runtime.jobs().rows[*started];
    return {
        .id = job.id,
        .owner = runtime.items().ids[owner_slot],
        .recipe = config.recipes.entries[job.recipe_idx].uid,
        .duration_ms = job.duration_ms,
        .remaining_ms = runtime.job_remaining_ms(*started),
    };
}

state::JobState start(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::identity::Identity owner_id,
    serakki::uid::Uid recipe_uid,
    serakki::condition::Scratch &conditions,
    serakki::production::input::Scratch &inputs
) {
    const auto &items = runtime.items();
    const auto owner_slot = serakki::item::find(items, owner_id);
    if (owner_slot == neon::kNoSlot)
        throw neon::Failure(
            neon::WireErrorCode::item_not_found, {{neon::FailureField::item_id, owner_id}}, "Owner missing."
        );

    const auto recipe_index = serakki::recipe::find(
        runtime.config().recipes, items.definitions[owner_slot], recipe_uid
    );
    if (recipe_index == neon::kNoDef)
        throw neon::Failure(
            neon::WireErrorCode::production_line_not_found,
            {{neon::FailureField::item_id, owner_id}, {neon::FailureField::production_uid, recipe_uid}},
            "Production recipe missing."
        );

    return start(runtime, records, owner_slot, recipe_index, false, conditions, inputs);
}

}
