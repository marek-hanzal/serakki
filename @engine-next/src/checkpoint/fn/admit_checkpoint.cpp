// long-file: 297 lines; one owner: checkpoint admission, whose checks share one failure precedence and one identity table.
#include "checkpoint/fn/admit_checkpoint.hpp"

#include "numeric/constant/safe_integer.hpp"
#include "numeric/schema/counter_value.hpp"
#include "numeric/schema/game_time.hpp"

#include <algorithm>
#include <boost/unordered/unordered_flat_map.hpp>
#include <boost/unordered/unordered_flat_set.hpp>
#include <cmath>
#include <limits>
#include <vector>

namespace serakki::inline next {
    namespace {
        // Refusal codes of checkpoint admission (`EngineErrorCode`).
        constexpr std::uint32_t invalid_runtime = 0x00020001, runtime_invalid = 0x00020002,
                                item_not_found = 0x00060002;

        Failure invalid() {
            return BareFailure{invalid_runtime};
        }

        // A persisted Counter: its value and bounds are authored reals with at least one bound.
        bool counter_admitted(const CounterState &state) {
            const auto value = CounterValue::admit(state.value);
            if (!value)
                return false;
            CounterBounds bounds;
            for (const auto &[bound, units, present] :
                 {std::tuple{state.min, &bounds.minimum, &bounds.has_minimum},
                  std::tuple{state.max, &bounds.maximum, &bounds.has_maximum}})
                if (bound) {
                    const auto admitted = CounterValue::admit(*bound);
                    if (!admitted)
                        return false;
                    *units = admitted->units;
                    *present = true;
                }
            return bounds.admits(*value);
        }

        // Value admission: every identity, UID, count and real within its domain.
        bool values_admitted(const Checkpoint &checkpoint) {
            const auto &state = checkpoint.state;
            const auto identity = [](Identity id) { return id >= 1 && id <= safe_integer; };
            if (checkpoint.sequence > safe_integer || checkpoint.identity_cursor > safe_integer ||
                std::ranges::all_of(checkpoint.random, [](auto word) { return word == 0; }) ||
                !GameTime::admit(state.time) || state.current_space > safe_integer ||
                (state.previous_space && !identity(*state.previous_space)) ||
                state.current_playlist_uid.value_or(1) == 0)
                return false;
            for (const auto &space : state.spaces)
                if (!identity(space.id) || space.owner_id > safe_integer || space.creating_def == 0 ||
                    space.active_def == 0)
                    return false;
            for (const auto &item : state.items) {
                if (!identity(item.id) || !identity(item.revision) || (item.item_hold_id && !identity(*item.item_hold_id)) ||
                    item.item_uid == 0 || !identity(item.location.space))
                    return false;
                if (item.counters)
                    for (const auto &[uid, counter] : item.counters->entries)
                        if (uid == 0 || !counter_admitted(counter))
                            return false;
                if (item.schedule)
                    for (const auto &[uid, schedule] : item.schedule->entries)
                        if (uid == 0 || schedule.remaining_ms > safe_integer)
                            return false;
            }
            for (const auto &job : state.jobs)
                if (!identity(job.id) || !identity(job.owner_item_id) || job.production_uid == 0 ||
                    job.duration_ms > safe_integer || job.remaining_ms > safe_integer)
                    return false;
            if (state.atmosphere_by_space)
                for (const auto &[space, atmosphere] : state.atmosphere_by_space->entries)
                    if (!identity(space) || atmosphere.atmosphere_uid == 0 ||
                        (atmosphere.transition && atmosphere.transition->from_atmosphere_uid == 0))
                        return false;
            return true;
        }

        enum class Role : std::uint8_t { item, revision, hold, space, job };
        struct Owned {
            Role role;
            std::size_t ordinal;
        };
    } // namespace

    std::optional<Failure> admit_world(const State &state, const Config &config) {
        boost::unordered_flat_map<Identity, Owned> roles;
        const auto role = [&](Identity id, Role expected) -> std::optional<std::size_t> {
            const auto found = roles.find(id);
            if (found == roles.end() || found->second.role != expected)
                return {};
            return found->second.ordinal;
        };
        const auto own = [&](Identity id, Role kind, std::size_t ordinal) {
            return id != 0 && id <= safe_integer && roles.emplace(id, Owned{kind, ordinal}).second;
        };
        for (std::size_t index = 0; index < state.items.size(); ++index) {
            const auto &item = state.items[index];
            if (config.item(item.item_uid) == absent_slot) {
                FailureFields fields;
                fields.item_uid = item.item_uid;
                return ReferencedFailure{item_not_found, fields};
            }
            if (!own(item.id, Role::item, index) || !own(item.revision, Role::revision, index) ||
                (item.item_hold_id && !own(*item.item_hold_id, Role::hold, index)))
                return invalid();
        }
        bool home = false;
        boost::unordered_flat_set<std::pair<Identity, Uid>> addresses;
        for (std::size_t index = 0; index < state.spaces.size(); ++index) {
            const auto &space = state.spaces[index];
            if (space.owner_id == 0 && space.creating_def == config.startup().current_space_uid)
                home = true;
            if (!own(space.id, Role::space, index) || config.space(space.creating_def) == absent_slot ||
                config.space(space.active_def) == absent_slot ||
                !addresses.emplace(space.owner_id, space.creating_def).second)
                return invalid();
        }
        for (std::size_t index = 0; index < state.jobs.size(); ++index)
            if (!own(state.jobs[index].id, Role::job, index))
                return invalid();
        if (state.current_space != 0 && !home)
            return invalid();
        if (state.current_space == 0) {
            if (!state.spaces.empty() || !state.items.empty() || !state.jobs.empty() || state.previous_space)
                return invalid();
        } else if (!role(state.current_space, Role::space))
            return invalid();
        if (state.previous_space && !role(*state.previous_space, Role::space))
            return invalid();

        // Inventory ownership forms a forest rooted at global Spaces.
        std::vector<std::uint8_t> colors(state.spaces.size(), 0);
        std::vector<std::size_t> path;
        for (std::size_t first = 0; first < state.spaces.size(); ++first) {
            path.clear();
            for (auto next = first; colors[next] != 2;) {
                if (colors[next] == 1)
                    return invalid();
                colors[next] = 1;
                path.push_back(next);
                const auto owner = state.spaces[next].owner_id;
                if (owner == 0)
                    break;
                const auto item = role(owner, Role::item);
                if (!item)
                    return invalid();
                const auto parent = role(state.items[*item].location.space, Role::space);
                if (!parent)
                    return invalid();
                next = *parent;
            }
            for (const auto visited : path)
                colors[visited] = 2;
        }

        std::vector<WorldIssue> issues;
        for (const auto &item : state.items) {
            if (item.counters) {
                std::vector<Uid> seen;
                auto counters = item.counters->entries;
                std::ranges::sort(counters, {}, &std::pair<Uid, CounterState>::first);
                for (const auto &[uid, counter] : counters) {
                    if (config.counter(uid) == absent_slot)
                        issues.emplace_back(CounterIssue{item.id, uid, CounterIssueReason::unexpected});
                    if (std::ranges::contains(seen, uid))
                        return invalid();
                    seen.push_back(uid);
                }
            }
            const auto &intervals =
                config.items()[config.item(item.item_uid)].source->interval.value_or(std::vector<config::Interval>{});
            bool invalid_phase = item.schedule && item.schedule->entries.size() != intervals.size();
            boost::unordered_flat_map<Uid, std::uint64_t> phases;
            if (item.schedule)
                for (const auto &[uid, schedule] : item.schedule->entries)
                    if (!phases.emplace(uid, schedule.remaining_ms).second)
                        invalid_phase = true;
            for (const auto &interval : intervals) {
                const auto [uid, period] = std::visit(
                    [](const auto &entry) { return std::pair{entry.uid, entry.interval_ms}; },
                    interval
                );
                if (period < 100 || period > safe_integer)
                    return invalid();
                if (!item.schedule)
                    continue;
                const auto found = phases.find(uid);
                if (found == phases.end() || found->second == 0 || found->second > period)
                    invalid_phase = true;
            }
            if (intervals.empty() && item.schedule)
                issues.emplace_back(ScheduleIssue{item.id, ScheduleIssueReason::unexpected_state});
            else if (!intervals.empty() && !item.schedule)
                issues.emplace_back(ScheduleIssue{item.id, ScheduleIssueReason::missing_state});
            else if (invalid_phase)
                issues.emplace_back(ScheduleIssue{item.id, ScheduleIssueReason::invalid_phase});
        }
        if (state.atmosphere_by_space) {
            std::vector<Identity> seen;
            for (const auto &[space, atmosphere] : state.atmosphere_by_space->entries) {
                bool valid = role(space, Role::space).has_value() &&
                             config.atmosphere(atmosphere.atmosphere_uid) != absent_slot;
                if (const auto &transition = atmosphere.transition)
                    valid = valid && config.atmosphere(transition->from_atmosphere_uid) != absent_slot &&
                            transition->duration > 0 && transition->duration <= 1440 &&
                            transition->elapsed >= 0 && transition->elapsed < transition->duration;
                if (!valid)
                    issues.emplace_back(AtmosphereIssue{space});
                if (std::ranges::contains(seen, space))
                    return invalid();
                seen.push_back(space);
            }
        }
        if (state.current_playlist_uid && config.playlist(*state.current_playlist_uid) == absent_slot)
            issues.emplace_back(PlaylistIssue{*state.current_playlist_uid});
        std::vector<Identity> job_owners;
        for (const auto &job : state.jobs) {
            const auto owner = role(job.owner_item_id, Role::item);
            if (!owner)
                issues.emplace_back(JobOwnerIssue{job.id, job.owner_item_id});
            else {
                const auto recipe = config.recipe(job.production_uid);
                if (recipe == absent_slot ||
                    config.recipes()[recipe].owner != config.item(state.items[*owner].item_uid))
                    issues.emplace_back(JobLineIssue{job.id, job.owner_item_id, job.production_uid});
            }
            if (std::ranges::contains(job_owners, job.owner_item_id))
                return invalid();
            job_owners.push_back(job.owner_item_id);
            if (job.remaining_ms > job.duration_ms)
                issues.emplace_back(JobTimeIssue{
                    job.id,
                    static_cast<double>(job.duration_ms),
                    static_cast<double>(job.remaining_ms),
                    JobTimeIssueReason::remaining_exceeds_duration
                });
        }

        // Cells: every Item on an enabled cell of its Space's active definition, one per cell.
        struct Conflict {
            std::size_t first;
            std::vector<Identity> items;
        };
        boost::unordered_flat_map<std::tuple<Identity, std::uint32_t, std::uint32_t>, std::size_t> cells;
        std::vector<std::optional<std::size_t>> conflict_of(state.items.size());
        std::vector<Conflict> conflicts;
        for (std::size_t index = 0; index < state.items.size(); ++index) {
            const auto &item = state.items[index];
            const auto key = std::tuple{item.location.space, item.location.position.x, item.location.position.y};
            const auto [cell, inserted] = cells.emplace(key, index);
            if (!inserted) {
                auto &conflict = conflict_of[cell->second];
                if (!conflict) {
                    conflict = conflicts.size();
                    conflicts.push_back({cell->second, {state.items[cell->second].id, item.id}});
                } else
                    conflicts[*conflict].items.push_back(item.id);
            }
            const auto space = role(item.location.space, Role::space);
            if (!space)
                return invalid();
            const auto definition = config.space(state.spaces[*space].active_def);
            if (definition == absent_slot ||
                !config.spaces()[definition].enabled_cell(item.location.position.x, item.location.position.y))
                issues.emplace_back(LocationUnavailableIssue{item.id, item.location});
        }
        std::ranges::sort(conflicts, {}, &Conflict::first);
        for (auto &conflict : conflicts)
            issues.emplace_back(
                LocationOccupiedIssue{std::move(conflict.items), state.items[conflict.first].location}
            );
        if (!issues.empty())
            return IssuesFailure{runtime_invalid, {std::move(issues)}};
        return {};
    }

    std::optional<Failure> admit_checkpoint(const Checkpoint &checkpoint, const Config &config) {
        if (!values_admitted(checkpoint))
            return invalid();
        if (auto refusal = admit_world(checkpoint.state, config))
            return refusal;
        const auto issued = [&](Identity id) { return id != 0 && id <= checkpoint.identity_cursor; };
        const auto &state = checkpoint.state;
        const bool within = std::ranges::all_of(state.spaces, [&](const auto &space) { return issued(space.id); }) &&
                            std::ranges::all_of(state.items, [&](const auto &item) {
                                return issued(item.id) && issued(item.revision) &&
                                       (!item.item_hold_id || issued(*item.item_hold_id));
                            }) &&
                            std::ranges::all_of(state.jobs, [&](const auto &job) { return issued(job.id); });
        return within ? std::nullopt : std::optional<Failure>{invalid()};
    }
} // namespace serakki::inline next
