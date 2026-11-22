#include "world-state/fn/capture.hpp"

#include "space-runtime/schema/space_runtime.hpp"
#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-runtime/schema/job_runtime.hpp"
#include "job-state/schema/job_state.hpp"
#include "kernel/clock.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"
#include "space-state/schema/space_state.hpp"
#include "uid/schema/uid.hpp"
#include "world-state/schema/world_state.hpp"
#include "runtime/service/runtime.hpp"
#include "space-runtime/schema/atmosphere_override.hpp"

#include <optional>
#include <vector>

namespace serakki::world::state {

using neon::kNoSlot;
using serakki::atmosphere::state::AtmosphereTransitionState;
using serakki::slot::Slot;
using serakki::uid::Uid;

WorldState capture(const runtime::Runtime &world) {
    WorldState world_state{};
    world_state.time = world.time();
    world_state.current_space = world.current_space();
    world_state.previous_space = world.previous_space();
    world_state.playlist_uid = world.playlist_uid();

    const auto &config = world.config();
    for (Slot space_slot = world.first_space(); space_slot != kNoSlot; space_slot = world.next_space(space_slot)) {
        const auto &space = world.space(space_slot);
        world_state.spaces.push_back({space.id, space.owner_id, space.creating_def, config.space(space.active_def).uid});
    }
    for (Slot item_slot = world.first_item(); item_slot != kNoSlot; item_slot = world.next_item(item_slot)) {
        world_state.items.push_back(world.read_item_state(item_slot, true));
    }
    for (Slot job_slot = world.first_job(); job_slot != kNoSlot; job_slot = world.next_job(job_slot)) {
        const auto &job = world.job(job_slot);
        const Uid recipe_uid = config.recipe(job.recipe_idx).uid;
        world_state.jobs.push_back(
            {job.id, world.item_id(job.owner_slot), recipe_uid, job.duration_ms, world.job_remaining_ms(job_slot)}
        );
    }
    if (world.has_atmosphere_map()) {
        world_state.atmospheres.emplace();
        for (Slot space_slot = world.first_atmosphere_space(); space_slot != kNoSlot;
             space_slot = world.next_atmosphere_space(space_slot)) {
            const auto &space = world.space(space_slot);
            std::optional<AtmosphereTransitionState> transition;
            if (space.atmosphere.from_uid != 0) {
                transition = AtmosphereTransitionState{space.atmosphere.from_uid, space.atmosphere.duration_ms, space.atmosphere.elapsed_ms};
            }
            world_state.atmospheres->push_back({space.id, config.atmosphere(space.atmosphere.target_idx).uid, transition});
        }
    }
    return world_state;
}

}
