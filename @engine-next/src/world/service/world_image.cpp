#include "world/service/world.hpp"

#include <algorithm>
#include <vector>

namespace serakki::inline next {
    namespace {
        CounterBounds bounds_of(const CounterState &state) {
            CounterBounds bounds;
            if (state.min) {
                bounds.minimum = CounterValue::admit(*state.min)->units;
                bounds.has_minimum = true;
            }
            if (state.max) {
                bounds.maximum = CounterValue::admit(*state.max)->units;
                bounds.has_maximum = true;
            }
            return bounds;
        }
    } // namespace

    void World::import(const State &state) {
        SK_ASSERT(items_order_[0].count == 0 && spaces_order_[0].count == 0);
        const auto spaces = static_cast<std::uint32_t>(state.spaces.size());
        const auto items = static_cast<std::uint32_t>(state.items.size());
        const auto jobs = static_cast<std::uint32_t>(state.jobs.size());
        reserve_spaces(spaces);
        reserve_items(items);
        job_core_.reserve(jobs);
        job_clock_.reserve(jobs);
        job_links_.reserve(jobs);

        journal_.set(clock_, 0, Clock{
            *GameTime::admit(state.time),
            state.current_playlist_uid.value_or(0),
            state.entry_seen.value_or(false),
            state.cheats.ever_enabled,
            state.cheats.speed_up_gameplay,
            state.atmosphere_by_space.has_value(),
        });
        journal_.set(places_, 0, Places{state.current_space, state.previous_space.value_or(0)});

        for (std::uint32_t row = 0; row < spaces; ++row) {
            const auto &space = state.spaces[row];
            journal_.set(spaces_, row, SpaceRow{space.id, space.owner_id, space.creating_def, space.active_def});
            append(space_links_, spaces_order_, row);
            index_.insert(space.id, {IdentityRole::space, row});
        }
        std::uint32_t counters = 0, timers = 0;
        for (const auto &item : state.items) {
            counters += item.counters ? static_cast<std::uint32_t>(item.counters->entries.size()) : 0;
            timers += item.schedule ? static_cast<std::uint32_t>(item.schedule->entries.size()) : 0;
        }
        counters_.reserve(counters);
        timers_.reserve(timers);
        counters = timers = 0;
        for (std::uint32_t row = 0; row < items; ++row) {
            const auto &item = state.items[row];
            const auto space = index_.find(item.location.space).row;
            const auto x = static_cast<std::uint8_t>(item.location.position.x);
            const auto y = static_cast<std::uint8_t>(item.location.position.y);
            journal_.set(item_core_, row, ItemCore{item.id, item.item_uid, space});
            journal_.set(item_cell_, row, ItemCell{x, y, item.counters.has_value(), item.schedule.has_value()});
            journal_.set(item_revision_, row, item.revision);
            journal_.set(item_hold_, row, item.item_hold_id.value_or(0));
            if (item.counters) {
                auto entries = item.counters->entries;
                std::ranges::sort(entries, {}, &std::pair<Uid, CounterState>::first);
                journal_.set(item_counters_, row, Run{counters, static_cast<std::uint32_t>(entries.size())});
                for (const auto &[uid, counter] : entries)
                    journal_.set(counters_, counters++, CounterCell{uid, *CounterValue::admit(counter.value), bounds_of(counter)});
            }
            if (item.schedule) {
                auto entries = item.schedule->entries;
                std::ranges::sort(entries, {}, &std::pair<Uid, ScheduleState>::first);
                journal_.set(item_timers_, row, Run{timers, static_cast<std::uint32_t>(entries.size())});
                for (const auto &[uid, schedule] : entries)
                    journal_.set(timers_, timers++, TimerCell{uid, schedule.remaining_ms});
            }
            append(item_links_, items_order_, row);
            index_.insert(item.id, {IdentityRole::item, row});
            journal_.set(grid_, space * 4096 + y * 64u + x, row + 1);
            journal_.set(occupancy_, space * 64 + y, occupancy_[space * 64 + y] | std::uint64_t{1} << x);
        }
        for (std::uint32_t row = 0; row < jobs; ++row) {
            const auto &job = state.jobs[row];
            journal_.set(job_core_, row, JobCore{job.id, job.owner_item_id, job.production_uid});
            journal_.set(job_clock_, row, JobClock{job.duration_ms, job.remaining_ms});
            append(job_links_, jobs_order_, row);
            index_.insert(job.id, {IdentityRole::job, row});
        }
        if (state.atmosphere_by_space)
            for (const auto &[space, atmosphere] : state.atmosphere_by_space->entries) {
                const auto row = index_.find(space).row;
                const auto &transition = atmosphere.transition;
                journal_.set(atmospheres_, row, AtmosphereCell{
                    atmosphere.atmosphere_uid,
                    transition ? transition->from_atmosphere_uid : Uid{0},
                    transition ? transition->duration : 0,
                    transition ? transition->elapsed : 0,
                });
                append(atmosphere_links_, atmospheres_order_, row);
            }
        journal_.set(pools_, 0, Pools{items, spaces, jobs, counters, timers});
        journal_.commit();
    }

    void World::export_state(State &state, bool exact) const {
        const auto &clock = clock_[0];
        const auto &places = places_[0];
        state.time = clock.time.minutes();
        state.entry_seen = clock.entry_seen;
        state.cheats = {clock.cheats_ever_enabled, clock.speed_up};
        state.current_space = places.current;
        state.previous_space = places.previous == 0 ? std::nullopt : std::optional{places.previous};
        state.current_playlist_uid = clock.playlist == 0 ? std::nullopt : std::optional{clock.playlist};
        state.spaces.clear();
        for (auto row = spaces_order_[0].head; row != no_row; row = space_links_[row].next) {
            const auto &space = spaces_[row];
            state.spaces.push_back({space.id, space.owner, space.creating, space.active});
        }
        state.items.clear();
        state.items.reserve(items_order_[0].count);
        for (auto row = items_order_[0].head; row != no_row; row = item_links_[row].next) {
            const auto &core = item_core_[row];
            const auto &cell = item_cell_[row];
            auto &item = state.items.emplace_back();
            item.id = core.id;
            item.revision = item_revision_[row];
            if (exact && item_hold_[row] != 0)
                item.item_hold_id = item_hold_[row];
            item.item_uid = core.definition;
            item.location = {spaces_[core.space].id, {cell.x, cell.y}};
            if (cell.has_counters) {
                auto &counters = item.counters.emplace();
                const auto run = item_counters_[row];
                for (auto index = run.first; index < run.first + run.count; ++index) {
                    const auto &counter = counters_[index];
                    CounterState value{counter.value.number(), {}, {}};
                    if (counter.bounds.has_minimum)
                        value.min = CounterValue{counter.bounds.minimum}.number();
                    if (counter.bounds.has_maximum)
                        value.max = CounterValue{counter.bounds.maximum}.number();
                    counters.entries.emplace_back(counter.uid, value);
                }
            }
            if (cell.has_schedule) {
                auto &schedule = item.schedule.emplace();
                const auto run = item_timers_[row];
                for (auto index = run.first; index < run.first + run.count; ++index)
                    schedule.entries.emplace_back(timers_[index].uid, ScheduleState{timers_[index].remaining_ms});
            }
        }
        state.jobs.clear();
        for (auto row = jobs_order_[0].head; row != no_row; row = job_links_[row].next) {
            const auto &core = job_core_[row];
            const auto &clock = job_clock_[row];
            state.jobs.push_back({core.id, core.owner, core.production, clock.duration_ms, clock.remaining_ms});
        }
        state.atmosphere_by_space.reset();
        if (clock.has_atmospheres) {
            auto &atmospheres = state.atmosphere_by_space.emplace();
            for (auto row = atmospheres_order_[0].head; row != no_row; row = atmosphere_links_[row].next) {
                const auto &cell = atmospheres_[row];
                AtmosphereState value{cell.atmosphere, {}};
                if (cell.from != 0)
                    value.transition = AtmosphereTransition{cell.from, cell.duration, cell.elapsed};
                atmospheres.entries.emplace_back(spaces_[row].id, value);
            }
        }
    }
} // namespace serakki::inline next
