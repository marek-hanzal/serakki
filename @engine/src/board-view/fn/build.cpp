#include "board-view/fn/build.hpp"
#include "artwork/fn/material.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "atmosphere/schema/catalog.hpp"
#include "atmosphere/schema/definition.hpp"
#include "board-location/schema/location.hpp"
#include "board-view/schema/actor.hpp"
#include "board-view/schema/view.hpp"
#include "condition/schema/result.hpp"
#include "config/schema/config.hpp"
#include "definition/schema/reference.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/items.hpp"
#include "item/schema/trigger.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job/fn/schedule.hpp"
#include "job/schema/jobs.hpp"
#include "production-input/fn/ready.hpp"
#include "production/fn/gate.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"

#include <memory>
#include <optional>
#include <vector>

namespace serakki::board::view {

    using serakki::session::Session;
    using serakki::slot::Slot;

    namespace {

        /*
         * Checks the triggered Recipe for an Item without a Job. Open triggers
         * expose Detail. Held Items and closed gates skip the material search.
         */
        bool shortcut(
            Session &session,
            Slot item_slot,
            const serakki::item::Definition &item,
            serakki::condition::Scratch &conditions,
            serakki::production::input::Scratch &inputs
        ) {
            if (item.trigger == serakki::item::Trigger::open || session.items.holds[item_slot] != 0) {
                return false;
            }
            const auto &recipe = session.config->recipes.entries[item.recipes.front()];
            return serakki::production::gate(session, item_slot, recipe.available_idx, conditions).active &&
                   serakki::production::gate(session, item_slot, recipe.run_while_idx, conditions).active &&
                   serakki::production::gate(session, item_slot, recipe.visible_idx, conditions).active &&
                   serakki::production::input::ready(session, item_slot, recipe, inputs);
        }

    } // namespace

    View build(
        Session &session,
        Slot space_slot,
        serakki::condition::Scratch &conditions,
        serakki::production::input::Scratch &inputs
    ) {
        const auto &items = session.items;
        const auto &config = *session.config;
        const auto &space = session.spaces.rows[space_slot];
        const auto &definition = config.spaces.entries[space.active_def];
        View view{space.id, definition.uid, definition.atmosphere.uid, {}, {}};
        view.actors.reserve(space.item_count);

        for (Slot item_slot = space.item_head; item_slot != slot::kNoSlot; item_slot = items.next_in_space[item_slot]) {
            const auto &item = config.items.entries[items.definitions[item_slot]];
            Actor actor{items.ids[item_slot], item.uid, 0, items.locations[item_slot]};
            const Slot job_slot = items.job_slots[item_slot];
            if (job_slot != slot::kNoSlot) {
                const auto &job = session.jobs.rows[job_slot];
                actor.running = serakki::production::gate(
                                    session,
                                    item_slot,
                                    config.recipes.entries[job.recipe_idx].run_while_idx,
                                    conditions
                                )
                                    .active &&
                                job.duration_ms > 0;
                if (job.duration_ms > 0) {
                    actor.remaining_ms = serakki::job::remaining(job, session.header.job_timeline_ms);
                    actor.duration_ms = job.duration_ms;
                }
            }
            actor.material_uid = serakki::artwork::material(session, item_slot, conditions);
            actor.shortcut = job_slot == slot::kNoSlot && shortcut(session, item_slot, item, conditions, inputs);
            view.actors.push_back(actor);
        }

        if (space.atmosphere.present) {
            view.atmosphere_uid = config.atmospheres.entries[space.atmosphere.target_idx].uid;
            if (space.atmosphere.from_uid != 0) {
                view.transition = serakki::atmosphere::state::AtmosphereTransitionState{
                    space.atmosphere.from_uid,
                    space.atmosphere.duration_ms,
                    space.atmosphere.elapsed_ms,
                };
            }
        }
        return view;
    }

} // namespace serakki::board::view
