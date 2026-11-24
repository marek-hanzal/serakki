#include "production-control/fn/cancel.hpp"

#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item-reference/fn/resolve.hpp"
#include "item-reference/schema/board.hpp"
#include "item-reference/schema/reference.hpp"
#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/cancel.hpp"
#include "job/fn/find.hpp"
#include "job/schema/jobs.hpp"
#include "production-control/fn/enabled.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"

#include <memory>
#include <optional>
#include <string>
#include <vector>

namespace serakki::production::control {

    bool cancel(
        serakki::session::Session &session,
        serakki::record::Records &records,
        const serakki::item::reference::Board &owner,
        serakki::identity::Identity job_id,
        serakki::condition::Scratch &conditions
    ) {
        const auto &jobs = session.jobs;
        const auto job_slot = serakki::job::find(jobs, job_id);
        if (job_slot == slot::kNoSlot || session.items.ids[jobs.rows[job_slot].owner_slot] != owner.id) {
            return false;
        }

        const serakki::slot::Slot owner_slot =
            serakki::item::reference::resolve(session, {owner.id, 0, owner.def_uid, owner.location, false});
        const auto &job = jobs.rows[job_slot];
        if (!enabled(session, owner_slot, job.recipe_idx, std::optional{job.id}, conditions)) {
            throw error::make(
                serakki::error::WireErrorCode::control_unavailable,
                {{serakki::error::FailureField::item_id, owner.id},
                 {serakki::error::FailureField::production_uid, session.config->recipes.entries[job.recipe_idx].uid}},
                "Line control is unavailable."
            );
        }

        serakki::job::cancel(session, records, job_slot);
        return true;
    }

} // namespace serakki::production::control
