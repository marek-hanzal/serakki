#include "production-control/fn/cancel.hpp"

#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "recipe/schema/catalog.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "item-reference/fn/resolve.hpp"
#include "item-reference/schema/board.hpp"
#include "item-reference/schema/reference.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/cancel.hpp"
#include "kernel/types.hpp"
#include "production-control/fn/enabled.hpp"
#include "runtime-item/schema/items.hpp"
#include "job/fn/find.hpp"
#include "job/schema/jobs.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "recipe/schema/recipe.hpp"

#include <optional>
#include <string>
#include <vector>

namespace serakki::production::control {

bool cancel(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    const serakki::item::reference::Board &owner,
    serakki::identity::Identity job_id,
    serakki::condition::Scratch &conditions
) {
    const auto &jobs = runtime.jobs();
    const auto job_slot = serakki::job::find(jobs, job_id);
    if (job_slot == neon::kNoSlot || runtime.items().id(jobs.rows[job_slot].owner_slot) != owner.id) return false;

    const serakki::slot::Slot owner_slot =
        serakki::item::reference::resolve(runtime, {owner.id, 0, owner.def_uid, owner.location, false});
    const auto &job = jobs.rows[job_slot];
    if (!enabled(runtime, owner_slot, job.recipe_idx, std::optional{job.id}, conditions)) {
        throw neon::Failure(
            neon::WireErrorCode::control_unavailable,
            {{neon::FailureField::item_id, owner.id},
             {neon::FailureField::production_uid, runtime.config().recipes.entries[job.recipe_idx].uid}},
            "Line control is unavailable."
        );
    }

    serakki::job::cancel(runtime, records, job_slot);
    return true;
}

}
