#include "job/fn/cancel.hpp"

#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "recipe/schema/catalog.hpp"
#include "error/failure.hpp"
#include "identity/schema/identity.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "kernel/types.hpp"
#include "record/fn/append.hpp"
#include "record/schema/records.hpp"
#include "runtime-item/schema/items.hpp"
#include "job/fn/find.hpp"
#include "job/schema/jobs.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "recipe/schema/recipe.hpp"

#include <string>
#include <vector>

namespace serakki::job {

void cancel(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::slot::Slot job_slot
) {
    const auto &job = runtime.jobs().rows[job_slot];
    const auto &items = runtime.items();
    const auto owner_slot = job.owner_slot;
    const auto owner_id = items.id(owner_slot);
    if (items.hold(owner_slot) != 0)
        throw neon::Failure(
            neon::WireErrorCode::item_held, {{neon::FailureField::item_id, owner_id}}, "Item is held."
        );

    const auto space_id = items.location(owner_slot).space;
    const auto owner_uid = runtime.item_uid(owner_slot);
    const auto recipe_uid = runtime.config().recipes.entries[job.recipe_idx].uid;
    const auto job_id = job.id;
    runtime.erase_job(job_slot);
    using serakki::job::record::JobRecord;
    serakki::record::append(
        records, JobRecord{JobRecord::Kind::cancelled, space_id, job_id, owner_id, owner_uid, recipe_uid}
    );
}

bool cancel(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::identity::Identity owner_id,
    serakki::identity::Identity job_id
) {
    const auto &jobs = runtime.jobs();
    const auto job_slot = serakki::job::find(jobs, job_id);
    if (job_slot == neon::kNoSlot || runtime.items().id(jobs.rows[job_slot].owner_slot) != owner_id) return false;

    cancel(runtime, records, job_slot);
    return true;
}

}
