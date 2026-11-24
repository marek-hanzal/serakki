#include "job-state/fn/capture.hpp"

#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job-state/schema/job_state.hpp"
#include "job/fn/schedule.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "time/schema/milliseconds.hpp"

#include <vector>

namespace serakki::job::state {

    JobState capture(
        const serakki::job::runtime::JobRuntime &job,
        const serakki::item::Items &items,
        const serakki::recipe::Catalog &recipes,
        serakki::time::Milliseconds timeline
    ) noexcept {
        return {
            .id = job.id,
            .owner = items.ids[job.owner_slot],
            .recipe = recipes.entries[job.recipe_idx].uid,
            .duration_ms = job.duration_ms,
            .remaining_ms = serakki::job::remaining(job, timeline),
        };
    }

} // namespace serakki::job::state
