#include "session/fn/restore.hpp"
#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "atmosphere/fn/find.hpp"
#include "atmosphere/fn/override.hpp"
#include "board-location/schema/location.hpp"
#include "clock/fn/set.hpp"
#include "clock/schema/clock.hpp"
#include "config/schema/config.hpp"
#include "counter-runtime/schema/counter_runtime.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "counter/fn/find.hpp"
#include "definition/schema/index.hpp"
#include "interval/fn/schedule.hpp"
#include "item-runtime/schema/counters.hpp"
#include "item-runtime/schema/deadlines.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/fn/find.hpp"
#include "item/fn/lifecycle.hpp"
#include "item/schema/items.hpp"
#include "job-state/schema/job_state.hpp"
#include "job/fn/lifecycle.hpp"
#include "playlist/fn/select.hpp"
#include "recipe/fn/find.hpp"
#include "session-state/schema/state.hpp"
#include "session/schema/session.hpp"
#include "slot/schema/slot.hpp"
#include "space-navigation/fn/history.hpp"
#include "space-state/schema/space_state.hpp"
#include "space/fn/find.hpp"
#include "space/fn/lifecycle.hpp"
#include "vector/fn/buffer.hpp"
#include "vector/fn/edit.hpp"
#include "vector/fn/view.hpp"

#include <algorithm>
#include <cstdint>
#include <memory>
#include <optional>
#include <span>
#include <utility>
#include <vector>

namespace serakki::session {

    using serakki::definition::kNoIndex;
    using serakki::slot::kNoSlot;
    using serakki::slot::Slot;

    void restore(Session &session, const state::State &state) {
        const auto &config = *session.config;
        serakki::clock::set(session, state.time);
        serakki::space::navigation::set_current(session, state.current_space);
        serakki::space::navigation::set_previous(session, state.previous_space);
        serakki::playlist::select(session, state.playlist_uid);
        serakki::atmosphere::set_map(session, state.atmospheres.has_value());

        for (const auto &space_state : state.spaces) {
            const definition::Index active_definition_index =
                serakki::space::find(config.spaces, space_state.active_def);
            serakki::space::insert(
                session,
                space_state.id,
                space_state.owner,
                space_state.creating_def,
                active_definition_index
            );
        }

        for (const auto &item_state : state.items) {
            const definition::Index item_definition_index = serakki::item::find(config.items, item_state.def_uid);
            const Slot space_slot = serakki::space::find(session.spaces, item_state.location.space);
            serakki::item::runtime::Counters counters;
            if (item_state.counters) {
                vector::reserve(counters, static_cast<std::uint32_t>(item_state.counters->size()));
                for (const auto &counter_state : *item_state.counters) {
                    const auto counter_index = serakki::counter::find(config.counters, counter_state.uid);
                    vector::push_back(counters, {counter_state.uid, counter_index, counter_state.state});
                }
            }
            serakki::item::runtime::Deadlines interval_deadlines;
            if (item_state.schedule) {
                const auto &schedule = *item_state.schedule;
                vector::resize(interval_deadlines, static_cast<std::uint32_t>(schedule.size()));
                /* Admitted phases and deadline slots use the same UID order. */
                std::ranges::transform(
                    schedule,
                    vector::view(interval_deadlines).begin(),
                    &serakki::item::state::ItemIntervalState::remaining_ms
                );
            }
            serakki::item::insert(
                session,
                item_state.id,
                item_state.revision,
                item_state.hold,
                item_definition_index,
                item_state.location,
                space_slot,
                item_state.counters.has_value(),
                std::move(counters),
                std::move(interval_deadlines)
            );
        }

        for (const auto &job_state : state.jobs) {
            const Slot owner_slot = serakki::item::find(session.items, job_state.owner);
            const definition::Index recipe_index =
                serakki::recipe::find(config.recipes, session.items.definitions[owner_slot], job_state.recipe);
            serakki::job::insert(
                session,
                job_state.id,
                owner_slot,
                recipe_index,
                job_state.duration_ms,
                job_state.remaining_ms
            );
        }

        if (state.atmospheres) {
            for (const auto &atmosphere_state : *state.atmospheres) {
                const Slot space_slot = serakki::space::find(session.spaces, atmosphere_state.space_id);
                const definition::Index target_index =
                    serakki::atmosphere::find(config.atmospheres, atmosphere_state.target_uid);
                if (space_slot != kNoSlot && target_index != kNoIndex) {
                    serakki::atmosphere::install(session, space_slot, target_index, atmosphere_state.transition);
                }
            }
        }

        serakki::interval::arm(session.intervals, session.items);
        session.dirty = false;
    }

} // namespace serakki::session
