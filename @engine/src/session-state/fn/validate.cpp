/* long-file: 289 lines; one validator checks identities, references and gameplay invariants across the same Session snapshot. */
#include "session-state/fn/validate.hpp"

#include "space/fn/find.hpp"
#include "item/fn/find.hpp"
#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "atmosphere/fn/find.hpp"
#include "board-location/schema/location.hpp"
#include "config/schema/config.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/wire_error_code.hpp"
#include "error/world_issue.hpp"
#include "error/schema/failure_ref.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-state/schema/job_state.hpp"
#include "clock/constant/day_ms.hpp"
#include "counter/fn/contains.hpp"
#include "counter/fn/find.hpp"
#include "counter/schema/value.hpp"
#include "flat-map/fn/edit.hpp"
#include "flat-map/fn/find.hpp"
#include "flat-map/schema/map.hpp"
#include "kernel/types.hpp"
#include "playlist/schema/catalog.hpp"
#include "recipe/fn/find.hpp"
#include "session-state/schema/state.hpp"
#include "slot/schema/slot.hpp"
#include "space-address/fn/insert_or_assign.hpp"
#include "space-address/fn/reserve.hpp"
#include "space-address/schema/index.hpp"
#include "space-address/schema/key.hpp"
#include "space-state/schema/space_state.hpp"
#include "space/fn/contains.hpp"
#include "uid/schema/uid.hpp"
#include "definition/schema/def_ref.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "start/schema/definition.hpp"
#include "item/schema/definition.hpp"
#include "item/schema/catalog.hpp"
#include "space/schema/catalog.hpp"
#include "space/schema/definition.hpp"

#include <algorithm>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <limits>
#include <optional>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

namespace serakki::session::state {

using serakki::config::Config;

namespace {

using neon::AtmosphereIssue;
using neon::CounterIssue;
using neon::DefIdx;
using serakki::error::FailureField;
using neon::JobReferenceIssue;
using neon::JobTimeIssue;
using neon::LocationIssue;
using neon::OccupiedLocationIssue;
using neon::PlaylistIssue;
using neon::ScheduleIssue;
using neon::ScheduleIssueReason;
using serakki::error::WireErrorCode;
using neon::WorldIssue;
using neon::kMaxSafeInt;
using neon::kNoDef;
using serakki::identity::Identity;
using serakki::uid::Uid;

[[noreturn]] void malformed(const char *msg) {
    throw error::make(WireErrorCode::invalid_runtime, msg);
}

enum class Role : std::uint8_t { item, rev, hold, space, job };

struct RoleEntry {
    Role role;
    std::uint32_t idx;
};

struct LocHash {
    std::size_t operator()(serakki::board::location::Location l) const noexcept {
        return std::hash<std::uint64_t>{}(
            l.space ^ (l.x * 0x9e3779b97f4a7c15ULL) ^ (l.y * 0xbf58476d1ce4e5b9ULL)
        );
    }
};

} // namespace

void validate(const State &state, const Config &config) {
    flat_map::Map<Identity, RoleEntry> roles;
    flat_map::reserve(roles, state.items.size() * 2 + state.spaces.size() + state.jobs.size() + 8);

    auto own = [&](Identity id, Role r, std::size_t idx) {
        if (id == 0 || id > kMaxSafeInt || !flat_map::try_emplace(roles, id, RoleEntry{r, static_cast<std::uint32_t>(idx)}))
            malformed("Live runtime identities must be unique positive safe integers.");
    };
    auto find_role = [&](Identity id, Role expected) -> std::optional<std::uint32_t> {
        const auto *p = flat_map::find(roles, id);
        if (!p || p->role != expected) return {};
        return p->idx;
    };

    for (std::size_t i = 0; i < state.items.size(); ++i) {
        const auto &it = state.items[i];
        if (serakki::item::find(config.items, it.def_uid) == kNoDef) {
            throw error::make(
                WireErrorCode::item_not_found,
                {{FailureField::item_uid, it.def_uid}},
                "Runtime Item definition is missing."
            );
        }
        own(it.id, Role::item, i);
        own(it.revision, Role::rev, i);
        if (it.hold) own(it.hold, Role::hold, i);
    }

    bool has_home = false;
    serakki::space::address::Index space_addresses;
    serakki::space::address::reserve(space_addresses, state.spaces.size());
    for (std::size_t i = 0; i < state.spaces.size(); ++i) {
        const auto &sp = state.spaces[i];
        if (sp.owner == 0 && sp.creating_def == config.start.current_space.uid) has_home = true;
        own(sp.id, Role::space, i);
        if (serakki::space::find(config.spaces, sp.creating_def) == kNoDef || serakki::space::find(config.spaces, sp.active_def) == kNoDef)
            malformed("Runtime Space definition is missing.");
        const bool unique_address = serakki::space::address::insert_or_assign(
            space_addresses, {sp.owner, sp.creating_def}, static_cast<serakki::slot::Slot>(i)
        );
        if (!unique_address) malformed("Runtime Space addresses must be unique.");
    }

    for (std::size_t i = 0; i < state.jobs.size(); ++i) own(state.jobs[i].id, Role::job, i);

    if (state.current_space != 0 && !has_home)
        malformed("Started world requires its canonical global home Space.");
    if (state.current_space == 0) {
        if (!state.spaces.empty() || !state.items.empty() || !state.jobs.empty() || state.previous_space != 0)
            malformed("Only an empty unstarted world can omit current Space.");
    } else if (!find_role(state.current_space, Role::space)) {
        malformed("Current Space is not initialized.");
    }
    if (state.previous_space != 0 && !find_role(state.previous_space, Role::space))
        malformed("Previous Space is not initialized.");

    // Cycle check in inventory ownership graph.
    std::vector<std::uint8_t> color(state.spaces.size(), 0);
    std::vector<std::size_t> path;
    for (std::size_t first = 0; first < state.spaces.size(); ++first) {
        if (color[first] == 2) continue;
        path.clear();
        std::size_t cur = first;
        while (color[cur] != 2) {
            if (color[cur] == 1) malformed("Inventory ownership contains a cycle.");
            color[cur] = 1;
            path.push_back(cur);
            const Identity owner = state.spaces[cur].owner;
            if (owner == 0) break;
            const auto item_idx = find_role(owner, Role::item);
            if (!item_idx) malformed("Inventory Space owner is missing.");
            const auto parent_sp = find_role(state.items[*item_idx].location.space, Role::space);
            if (!parent_sp) malformed("Item Space is not initialized.");
            cur = *parent_sp;
        }
        for (std::size_t v : path) color[v] = 2;
    }

    // Collect typed WorldIssues.
    std::vector<WorldIssue> issues;
    for (const auto &it : state.items) {
        if (it.counters) {
            std::unordered_set<Uid> seen_c;
            for (const auto &c : *it.counters) {
                const bool known = serakki::counter::find(config.counters, c.uid) != kNoDef;
                if (!known || !serakki::counter::contains(c.state.bounds, c.state.value))
                    issues.emplace_back(CounterIssue{it.id, c.uid, known});
                if (!seen_c.insert(c.uid).second) malformed("Counter receipt UID is duplicated.");
            }
        }
        const auto &def = config.items.entries[serakki::item::find(config.items, it.def_uid)];
        const auto &timers = def.intervals.authored;
        bool bad_phase = it.schedule && it.schedule->size() != timers.size();
        std::unordered_map<Uid, std::uint64_t> phases;
        if (it.schedule) {
            for (const auto &ph : *it.schedule) {
                if (!phases.emplace(ph.uid, ph.remaining_ms).second) bad_phase = true;
            }
        }
        for (const auto &tm : timers) {
            if (!it.schedule) continue;
            const auto found = phases.find(tm.uid);
            if (found == phases.end() || found->second == 0 || found->second > tm.period_ms) bad_phase = true;
        }
        if (timers.empty() && it.schedule)
            issues.emplace_back(ScheduleIssue{it.id, ScheduleIssueReason::unexpected});
        else if (!timers.empty() && !it.schedule)
            issues.emplace_back(ScheduleIssue{it.id, ScheduleIssueReason::missing});
        else if (bad_phase)
            issues.emplace_back(ScheduleIssue{it.id, ScheduleIssueReason::invalid_phase});
    }

    if (state.atmospheres) {
        const auto &catalog = config.atmospheres;
        std::unordered_set<Identity> seen_at;
        for (const auto &at : *state.atmospheres) {
            bool ok = find_role(at.space_id, Role::space).has_value() &&
                      serakki::atmosphere::find(catalog, at.target_uid) != kNoDef;
            if (at.transition) {
                const auto &tr = *at.transition;
                ok = ok && serakki::atmosphere::find(catalog, tr.from_uid) != kNoDef &&
                     tr.duration_ms <= serakki::clock::kDayMs &&
                     tr.elapsed_ms < tr.duration_ms;
            }
            if (!ok) issues.emplace_back(AtmosphereIssue{at.space_id});
            if (!seen_at.insert(at.space_id).second) malformed("Atmosphere Space is duplicated.");
        }
    }

    if (state.playlist_uid != 0 && !config.playlists.uids.contains(state.playlist_uid))
        issues.emplace_back(PlaylistIssue{state.playlist_uid});

    {
        std::unordered_set<Identity> job_owners;
        for (const auto &jb : state.jobs) {
            const auto oi = find_role(jb.owner, Role::item);
            if (!oi) {
                issues.emplace_back(JobReferenceIssue{jb.id, jb.owner, {}});
            } else {
                const DefIdx item_idx = serakki::item::find(config.items, state.items[*oi].def_uid);
                if (serakki::recipe::find(config.recipes, item_idx, jb.recipe) == kNoDef)
                    issues.emplace_back(JobReferenceIssue{jb.id, jb.owner, jb.recipe});
            }
            if (!job_owners.insert(jb.owner).second) malformed("Job owner has multiple active Jobs.");
            if (jb.duration_ms > kMaxSafeInt || jb.remaining_ms > jb.duration_ms)
                issues.emplace_back(JobTimeIssue{jb.id, jb.duration_ms, jb.remaining_ms});
        }
    }

    struct CellEntry {
        std::size_t first;
        std::size_t conflict = std::numeric_limits<std::size_t>::max();
    };
    struct Conflict {
        std::size_t first;
        std::vector<Identity> items;
    };
    std::unordered_map<serakki::board::location::Location, CellEntry, LocHash> cells;
    std::vector<Conflict> conflicts;
    for (std::size_t i = 0; i < state.items.size(); ++i) {
        const auto &it = state.items[i];
        const auto [cell, inserted] = cells.emplace(it.location, CellEntry{i});
        if (!inserted) {
            if (cell->second.conflict == std::numeric_limits<std::size_t>::max()) {
                cell->second.conflict = conflicts.size();
                conflicts.push_back({cell->second.first, {state.items[cell->second.first].id, it.id}});
            } else {
                conflicts[cell->second.conflict].items.push_back(it.id);
            }
        }
        const auto sp_idx = find_role(it.location.space, Role::space);
        if (!sp_idx) malformed("Item Space is not initialized.");
        const DefIdx sdef = serakki::space::find(config.spaces, state.spaces[*sp_idx].active_def);
        if (sdef == kNoDef || !serakki::space::contains(config.spaces.entries[sdef], it.location.x, it.location.y))
            issues.emplace_back(LocationIssue{it.id, it.location});
    }
    std::ranges::sort(conflicts, {}, &Conflict::first);
    for (auto &c : conflicts)
        issues.emplace_back(OccupiedLocationIssue{std::move(c.items), state.items[c.first].location});
    if (!issues.empty()) throw error::make(std::move(issues));
}

}
