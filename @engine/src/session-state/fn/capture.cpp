#include "item-state/fn/capture.hpp"

#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "atmosphere/schema/catalog.hpp"
#include "atmosphere/schema/definition.hpp"
#include "clock/schema/clock.hpp"
#include "config/schema/config.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/schema/items.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job-state/schema/job_state.hpp"
#include "job/fn/schedule.hpp"
#include "job/schema/jobs.hpp"
#include "recipe/schema/catalog.hpp"
#include "recipe/schema/recipe.hpp"
#include "session-state/fn/capture.hpp"
#include "session-state/schema/state.hpp"
#include "session/schema/header.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"
#include "space-runtime/schema/space_runtime.hpp"
#include "space-state/schema/space_state.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"
#include "space/schema/spaces.hpp"
#include "uid/schema/uid.hpp"

#include <memory>
#include <optional>
#include <vector>

namespace serakki::session::state {

    using serakki::atmosphere::state::AtmosphereTransitionState;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;
    using serakki::uid::Uid;

    State capture(const serakki::session::Session &session) {
        State state{};
        state.time = session.header.time;
        state.current_space = session.header.current_space;
        state.previous_space = session.header.previous_space;
        state.playlist_uid = session.header.playlist_uid;

        const auto &config = *session.config;
        const auto &spaces = session.spaces;
        for (Slot space_slot = spaces.head; space_slot != kNoSlot; space_slot = spaces.rows[space_slot].next_space) {
            const auto &space = spaces.rows[space_slot];
            state.spaces.push_back(
                {space.id, space.owner_id, space.creating_def, config.spaces.entries[space.active_def].uid}
            );
        }
        const auto &items = session.items;
        for (Slot item_slot = items.head; item_slot != kNoSlot; item_slot = items.next_in_order[item_slot]) {
            state.items.push_back(
                serakki::item::state::capture(session.items, session.config->items, session.header, item_slot, true)
            );
        }
        const auto &jobs = session.jobs;
        for (Slot job_slot = jobs.head; job_slot != kNoSlot; job_slot = jobs.rows[job_slot].next) {
            const auto &job = jobs.rows[job_slot];
            const Uid recipe_uid = config.recipes.entries[job.recipe_idx].uid;
            state.jobs.push_back(
                {job.id,
                 items.ids[job.owner_slot],
                 recipe_uid,
                 job.duration_ms,
                 serakki::job::remaining(session.jobs, session.header.job_timeline_ms, job_slot)}
            );
        }
        if (session.header.has_atmosphere_map) {
            state.atmospheres.emplace();
            for (Slot space_slot = spaces.atmosphere_head; space_slot != kNoSlot;
                 space_slot = spaces.rows[space_slot].atmosphere_next) {
                const auto &space = spaces.rows[space_slot];
                std::optional<AtmosphereTransitionState> transition;
                if (space.atmosphere.from_uid != 0) {
                    transition = AtmosphereTransitionState{space.atmosphere.from_uid,
                                                           space.atmosphere.duration_ms,
                                                           space.atmosphere.elapsed_ms};
                }
                const auto &definition = config.atmospheres.entries[space.atmosphere.target_idx];
                state.atmospheres->push_back({space.id, definition.uid, transition});
            }
        }
        return state;
    }

} // namespace serakki::session::state
