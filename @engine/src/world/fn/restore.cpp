#include "world/fn/restore.hpp"

#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "board-location/schema/location.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-state/schema/job_state.hpp"
#include "kernel/clock.hpp"
#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"
#include "space-state/schema/space_state.hpp"
#include "world-state/schema/world_state.hpp"
#include "world/undo_journal.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"

#include <cstdint>
#include <optional>
#include <utility>
#include <vector>

namespace serakki::world {

using neon::DefIdx;
using neon::ItemCounters;
using neon::ItemDeadlines;
using neon::kNoDef;
using neon::kNoSlot;
using serakki::slot::Slot;

void restore(neon::World &world, const state::WorldState &world_state) {
    const auto &config = world.config();
    world.set_time(world_state.time);
    world.set_cheats(world_state.cheats_ever_enabled, world_state.speed_up);
    world.set_current_space(world_state.current_space);
    world.set_previous_space(world_state.previous_space);
    world.set_playlist(world_state.playlist_uid);
    world.set_has_atmosphere_map(world_state.atmospheres.has_value());

    for (const auto &space_state : world_state.spaces) {
        const DefIdx active_definition_index = config.find_space(space_state.active_def);
        world.import_space(space_state.id, space_state.owner, space_state.creating_def, active_definition_index);
    }

    for (const auto &item_state : world_state.items) {
        const DefIdx item_definition_index = config.find_item(item_state.def_uid);
        const Slot space_slot = world.find_space(item_state.location.space);
        ItemCounters counters;
        if (item_state.counters) {
            counters.reserve(static_cast<std::uint32_t>(item_state.counters->size()));
            for (const auto &counter_state : *item_state.counters) {
                counters.push_back({counter_state.uid, config.find_counter(counter_state.uid), counter_state.state});
            }
        }
        ItemDeadlines interval_deadlines;
        if (item_state.schedule) {
            const auto &item_definition = config.item(item_definition_index);
            const auto &interval_receipts = item_definition.interval_receipts;
            interval_deadlines.resize(static_cast<std::uint32_t>(interval_receipts.size()), 0);
            for (const auto &interval_state : *item_state.schedule) {
                for (std::uint32_t receipt_slot = 0; receipt_slot < interval_receipts.size(); ++receipt_slot) {
                    const DefIdx interval_index = interval_receipts[receipt_slot];
                    if (item_definition.intervals[interval_index].uid == interval_state.uid) {
                        interval_deadlines[receipt_slot] = interval_state.remaining_ms;
                        break;
                    }
                }
            }
        }
        world.import_item(
            item_state.id,
            item_state.revision,
            item_state.hold,
            item_definition_index,
            item_state.location,
            space_slot,
            item_state.counters.has_value(),
            std::move(counters),
            item_state.schedule.has_value(),
            std::move(interval_deadlines)
        );
    }

    for (const auto &job_state : world_state.jobs) {
        const Slot owner_slot = world.find_item(job_state.owner);
        const DefIdx recipe_index = config.find_recipe(world.item_def(owner_slot), job_state.recipe);
        world.import_job(job_state.id, owner_slot, recipe_index, job_state.duration_ms, job_state.remaining_ms);
    }

    if (world_state.atmospheres) {
        for (const auto &atmosphere_state : *world_state.atmospheres) {
            const Slot space_slot = world.find_space(atmosphere_state.space_id);
            const DefIdx target_index = config.find_atmosphere(atmosphere_state.target_uid);
            if (space_slot != kNoSlot && target_index != kNoDef) {
                world.install_atmosphere(space_slot, target_index, atmosphere_state.transition);
            }
        }
    }

    world.finalize_import();
    world.clear_dirty();
}

}
