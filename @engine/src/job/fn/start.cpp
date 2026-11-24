#include "job/fn/start.hpp"
#include "condition/fn/evaluate.hpp"
#include "condition/fn/live.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/index.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "identity/schema/identity.hpp"
#include "item/fn/find.hpp"
#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job-state/schema/job_state.hpp"
#include "job/fn/schedule.hpp"
#include "job/schema/jobs.hpp"
#include "production/fn/failure.hpp"
#include "production/fn/start.hpp"
#include "production/schema/start_refusal.hpp"
#include "recipe/fn/find.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "uid/schema/uid.hpp"

#include <expected>
#include <memory>
#include <string>
#include <vector>

namespace serakki::job {

    state::JobState start(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::slot::Slot owner_slot,
        definition::Index recipe_index,
        bool require_visible,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    ) {
        const auto context = serakki::condition::live(session, owner_slot);
        const auto &config = *session.config;
        if (require_visible) {
            const auto visible_index = config.recipes.entries[recipe_index].visible_idx;
            if (visible_index != definition::kNoIndex &&
                !serakki::condition::evaluate(visible_index, context, conditions).active) {
                throw error::make(serakki::error::WireErrorCode::action_line_unavailable, "Action recipe is hidden.");
            }
        }

        const auto started =
            serakki::production::start(session, records, owner_slot, recipe_index, context, conditions, inputs);
        if (!started) {
            throw serakki::production::failure(started.error());
        }

        const auto &job = session.jobs.rows[*started];
        return {
            .id = job.id,
            .owner = session.items.ids[owner_slot],
            .recipe = config.recipes.entries[job.recipe_idx].uid,
            .duration_ms = job.duration_ms,
            .remaining_ms = serakki::job::remaining(session.jobs, session.header.job_timeline_ms, *started),
        };
    }

    state::JobState start(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::identity::Identity owner_id,
        serakki::uid::Uid recipe_uid,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    ) {
        const auto &items = session.items;
        const auto owner_slot = serakki::item::find(items, owner_id);
        if (owner_slot == slot::kNoSlot) {
            throw error::make(
                serakki::error::WireErrorCode::item_not_found,
                {{serakki::error::FailureField::item_id, owner_id}},
                "Owner missing."
            );
        }

        const auto recipe_index =
            serakki::recipe::find(session.config->recipes, items.definitions[owner_slot], recipe_uid);
        if (recipe_index == definition::kNoIndex) {
            throw error::make(
                serakki::error::WireErrorCode::production_line_not_found,
                {{serakki::error::FailureField::item_id, owner_id},
                 {serakki::error::FailureField::production_uid, recipe_uid}},
                "Production recipe missing."
            );
        }

        return start(session, records, owner_slot, recipe_index, false, conditions, inputs);
    }

} // namespace serakki::job
