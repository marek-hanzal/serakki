#include "job/fn/cancel.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item/fn/definition_uid.hpp"
#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/find.hpp"
#include "job/fn/lifecycle.hpp"
#include "job/schema/jobs.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "record/fn/append.hpp"
#include "record/schema/records.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"

#include <memory>
#include <string>
#include <vector>

namespace serakki::job {

    void cancel(serakki::session::Session &session, serakki::record::Records &records, serakki::slot::Slot job_slot) {
        const auto &job = session.jobs.rows[job_slot];
        const auto &items = session.items;
        const auto owner_slot = job.owner_slot;
        const auto owner_id = items.ids[owner_slot];
        if (items.holds[owner_slot] != 0) {
            throw error::make(
                serakki::error::WireErrorCode::item_held,
                {{serakki::error::FailureField::item_id, owner_id}},
                "Item is held."
            );
        }

        const auto space_id = items.locations[owner_slot].space;
        const auto owner_uid = serakki::item::definition_uid(session.items, session.config->items, owner_slot);
        const auto recipe_uid = session.config->recipes.entries[job.recipe_idx].uid;
        const auto job_id = job.id;
        serakki::job::erase(session, job_slot);
        using serakki::job::record::JobRecord;
        serakki::record::append(
            records,
            JobRecord{JobRecord::Kind::cancelled, space_id, job_id, owner_id, owner_uid, recipe_uid}
        );
    }

    bool cancel(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::identity::Identity owner_id,
        serakki::identity::Identity job_id
    ) {
        const auto &jobs = session.jobs;
        const auto job_slot = serakki::job::find(jobs, job_id);
        if (job_slot == slot::kNoSlot || session.items.ids[jobs.rows[job_slot].owner_slot] != owner_id) {
            return false;
        }

        cancel(session, records, job_slot);
        return true;
    }

} // namespace serakki::job
