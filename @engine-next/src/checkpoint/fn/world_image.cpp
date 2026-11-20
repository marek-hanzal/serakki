#include "checkpoint/fn/world_image.hpp"

#include "world/service/world_read.hpp"

#include <algorithm>
#include <vector>

namespace serakki::inline next {
    namespace {
        // Admission proved every persisted Counter value and bound.
        World::CounterCell counter_cell(Uid uid, const CounterState &state) {
            CounterBounds bounds;
            if (state.min) {
                bounds.minimum = CounterValue::admit(*state.min)->units;
                bounds.has_minimum = true;
            }
            if (state.max) {
                bounds.maximum = CounterValue::admit(*state.max)->units;
                bounds.has_maximum = true;
            }
            return {uid, *CounterValue::admit(state.value), bounds};
        }
    } // namespace

    void import_state(World &world, const State &state) {
        const auto read = world.read();
        SK_ASSERT(read.item_count() == 0 && read.space_count() == 0 && read.job_count() == 0);
        // A restored World starts its timeline at 0: deadlines are the saved remaining times.
        world.update_clock({
            *GameTime::admit(state.time),
            state.current_playlist_uid.value_or(0),
            state.entry_seen.value_or(false),
            state.cheats.ever_enabled,
            state.cheats.speed_up_gameplay,
            state.atmosphere_by_space.has_value(),
        });
        world.update_places({state.current_space, state.previous_space.value_or(0)});
        for (const auto &space : state.spaces)
            world.append_space({space.id, space.owner_id, space.creating_def, space.active_def});
        std::vector<World::CounterCell> counters;
        std::vector<World::TimerCell> timers;
        for (const auto &item : state.items) {
            counters.clear();
            timers.clear();
            if (item.counters)
                for (const auto &[uid, counter] : item.counters->entries)
                    counters.push_back(counter_cell(uid, counter));
            if (item.schedule)
                for (const auto &[uid, schedule] : item.schedule->entries)
                    timers.push_back({uid, schedule.remaining_ms});
            std::ranges::sort(counters, {}, &World::CounterCell::uid);
            std::ranges::sort(timers, {}, &World::TimerCell::uid);
            const auto &position = item.location.position;
            world.append_item(
                {item.id, read.config().item(item.item_uid), read.space_row(item.location.space)},
                {static_cast<std::uint8_t>(position.x), static_cast<std::uint8_t>(position.y),
                 item.counters.has_value(), item.schedule.has_value()},
                item.revision,
                item.item_hold_id.value_or(0),
                counters,
                timers
            );
        }
        for (const auto row : world.read().spaces())
            if (read.space(row).owner != 0)
                world.own_space(row);
        for (const auto &job : state.jobs)
            world.append_job({job.id, job.owner_item_id, job.production_uid}, {job.duration_ms, job.remaining_ms});
        if (state.atmosphere_by_space)
            for (const auto &[space, atmosphere] : state.atmosphere_by_space->entries) {
                const auto &transition = atmosphere.transition;
                world.set_atmosphere(
                    read.space_row(space),
                    {atmosphere.atmosphere_uid, transition ? transition->from_atmosphere_uid : Uid{0},
                     transition ? transition->duration : 0, transition ? transition->elapsed : 0}
                );
            }
    }

    StateItem capture_item(const WorldRead &read, std::uint32_t row, bool exact) {
        const auto core = read.item_core(row);
        const auto cell = read.item_cell(row);
        StateItem item;
        item.id = core.id;
        item.revision = read.item_revision(row);
        if (exact && read.item_hold(row) != 0)
            item.item_hold_id = read.item_hold(row);
        item.item_uid = read.config().items()[core.definition].uid;
        item.location = {read.space(core.space).id, {cell.x, cell.y}};
        if (cell.has_counters) {
            auto &counters = item.counters.emplace();
            for (std::uint32_t index = 0; index < read.counter_count(row); ++index) {
                const auto counter = read.counter_at(row, index);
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
            const auto now = read.timer_now(core.id);
            for (std::uint32_t index = 0; index < read.timer_count(row); ++index) {
                const auto timer = read.timer_at(row, index);
                schedule.entries.emplace_back(timer.uid, ScheduleState{timer.deadline - now});
            }
        }
        return item;
    }

    void export_state(const World &world, State &state, bool exact) {
        const auto read = world.read();
        const auto &config = read.config();
        const auto clock = read.clock();
        const auto places = read.places();
        state.time = clock.time.minutes();
        state.entry_seen = clock.entry_seen;
        state.cheats = {clock.cheats_ever_enabled, clock.speed_up};
        state.current_space = places.current;
        state.previous_space = places.previous == 0 ? std::nullopt : std::optional{places.previous};
        state.current_playlist_uid = clock.playlist == 0 ? std::nullopt : std::optional{clock.playlist};
        state.spaces.clear();
        for (const auto row : read.spaces()) {
            const auto space = read.space(row);
            state.spaces.push_back({space.id, space.owner, space.creating, space.active});
        }
        state.items.clear();
        state.items.reserve(read.item_count());
        for (const auto row : read.items()) {
            state.items.push_back(capture_item(read, row, exact));
        }
        state.jobs.clear();
        for (const auto row : read.jobs()) {
            const auto core = read.job_core(row);
            const auto job = read.job_clock(row);
            const bool conditional = config.recipes()[config.recipe(core.production)].run_while != 0;
            const auto remaining = conditional ? job.clock : job.clock > clock.timeline ? job.clock - clock.timeline : 0;
            state.jobs.push_back({core.id, core.owner, core.production, job.duration_ms, remaining});
        }
        state.atmosphere_by_space.reset();
        if (clock.has_atmospheres) {
            auto &atmospheres = state.atmosphere_by_space.emplace();
            for (const auto row : read.atmospheres()) {
                const auto cell = read.atmosphere(row);
                AtmosphereState value{cell.atmosphere, {}};
                if (cell.from != 0)
                    value.transition = AtmosphereTransition{cell.from, cell.duration, cell.elapsed};
                atmospheres.entries.emplace_back(read.space(row).id, value);
            }
        }
    }
} // namespace serakki::inline next
