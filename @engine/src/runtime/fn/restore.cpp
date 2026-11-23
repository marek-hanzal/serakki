#include "runtime/fn/restore.hpp"

#include "space/fn/find.hpp"
#include "item/fn/find.hpp"
#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "atmosphere/fn/find.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "recipe/fn/find.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "counter/fn/find.hpp"
#include "item-runtime/schema/counters.hpp"
#include "item-runtime/schema/deadlines.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-state/schema/job_state.hpp"
#include "clock/schema/clock.hpp"
#include "kernel/types.hpp"
#include "runtime-state/schema/state.hpp"
#include "runtime/service/runtime.hpp"
#include "slot/schema/slot.hpp"
#include "space-state/schema/space_state.hpp"
#include "runtime-space/schema/spaces.hpp"
#include "runtime-item/schema/items.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/catalog.hpp"

#include <cstdint>
#include <optional>
#include <utility>
#include <vector>

namespace serakki::runtime {

using neon::DefIdx;
using neon::kNoDef;
using neon::kNoSlot;
using serakki::slot::Slot;

void restore(Runtime &runtime, const state::State &state) {
    const auto &config = runtime.config();
    runtime.set_time(state.time);
    runtime.set_current_space(state.current_space);
    runtime.set_previous_space(state.previous_space);
    runtime.set_playlist(state.playlist_uid);
    runtime.set_has_atmosphere_map(state.atmospheres.has_value());

    for (const auto &space_state : state.spaces) {
        const DefIdx active_definition_index = serakki::space::find(config.spaces, space_state.active_def);
        runtime.import_space(space_state.id, space_state.owner, space_state.creating_def, active_definition_index);
    }

    for (const auto &item_state : state.items) {
        const DefIdx item_definition_index = serakki::item::find(config.items, item_state.def_uid);
        const Slot space_slot = runtime.spaces().find(item_state.location.space);
        serakki::item::runtime::Counters counters;
        if (item_state.counters) {
            counters.reserve(static_cast<std::uint32_t>(item_state.counters->size()));
            for (const auto &counter_state : *item_state.counters) {
                const auto counter_index = serakki::counter::find(config.counters, counter_state.uid);
                counters.push_back({counter_state.uid, counter_index, counter_state.state});
            }
        }
        serakki::item::runtime::Deadlines interval_deadlines;
        if (item_state.schedule) {
            const auto &intervals = config.items.entries[item_definition_index].intervals;
            interval_deadlines.resize(static_cast<std::uint32_t>(intervals.by_uid.size()), 0);
            for (const auto &interval_state : *item_state.schedule) {
                for (std::uint32_t receipt_slot = 0; receipt_slot < intervals.by_uid.size(); ++receipt_slot) {
                    const DefIdx interval_index = intervals.by_uid[receipt_slot];
                    if (intervals.authored[interval_index].uid == interval_state.uid) {
                        interval_deadlines[receipt_slot] = interval_state.remaining_ms;
                        break;
                    }
                }
            }
        }
        runtime.import_item(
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

    for (const auto &job_state : state.jobs) {
        const Slot owner_slot = runtime.items().find(job_state.owner);
        const DefIdx recipe_index = serakki::recipe::find(
            config.recipes, runtime.items().definition_index(owner_slot), job_state.recipe
        );
        runtime.import_job(job_state.id, owner_slot, recipe_index, job_state.duration_ms, job_state.remaining_ms);
    }

    if (state.atmospheres) {
        for (const auto &atmosphere_state : *state.atmospheres) {
            const Slot space_slot = runtime.spaces().find(atmosphere_state.space_id);
            const DefIdx target_index = serakki::atmosphere::find(config.atmospheres, atmosphere_state.target_uid);
            if (space_slot != kNoSlot && target_index != kNoDef) {
                runtime.install_atmosphere(space_slot, target_index, atmosphere_state.transition);
            }
        }
    }

    runtime.finalize_import();
    runtime.clear_dirty();
}

}
