// long-file: 269 lines; the shared WorldState validator checks runtime identities, references and state invariants against the compiled Config.
#include "world-state/fn/validate_world_state.hpp"

#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "board-location/schema/location.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "error/failure.hpp"
#include "error/world_issue.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-state/schema/job_state.hpp"
#include "kernel/counter.hpp"
#include "kernel/flat_map.hpp"
#include "kernel/types.hpp"
#include "space-state/schema/space_state.hpp"
#include "uid/schema/uid.hpp"
#include "world-state/schema/world_state.hpp"

#include <algorithm>
#include <cmath>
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

namespace serakki::world::state {

using neon::Config;

namespace {

using neon::AtmosphereIssue;
using neon::CounterIssue;
using neon::DefIdx;
using neon::Failure;
using neon::FailureField;
using neon::FlatMap;
using neon::JobReferenceIssue;
using neon::JobTimeIssue;
using neon::LocationIssue;
using neon::OccupiedLocationIssue;
using neon::PlaylistIssue;
using neon::ScheduleIssue;
using neon::ScheduleIssueReason;
using neon::SpaceAddrMap;
using neon::WireErrorCode;
using neon::WorldIssue;
using neon::kMaxSafeInt;
using neon::kNoDef;
using neon::kStepMs;
using serakki::identity::Identity;
using serakki::uid::Uid;

[[noreturn]] void malformed(const char *msg) {
    throw Failure(WireErrorCode::invalid_runtime, msg);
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

void validate_world_state(const WorldState &img, const Config &cfg) {
    FlatMap<Identity, RoleEntry> roles;
    roles.reserve(img.items.size() * 2 + img.spaces.size() + img.jobs.size() + 8);

    auto own = [&](Identity id, Role r, std::size_t idx) {
        if (id == 0 || id > kMaxSafeInt || !roles.try_emplace(id, RoleEntry{r, static_cast<std::uint32_t>(idx)}))
            malformed("Live runtime identities must be unique positive safe integers.");
    };
    auto find_role = [&](Identity id, Role expected) -> std::optional<std::uint32_t> {
        const auto *p = roles.find(id);
        if (!p || p->role != expected) return {};
        return p->idx;
    };

    for (std::size_t i = 0; i < img.items.size(); ++i) {
        const auto &it = img.items[i];
        if (cfg.find_item(it.def_uid) == kNoDef) {
            throw Failure(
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
    SpaceAddrMap addrs;
    addrs.reserve(img.spaces.size());
    for (std::size_t i = 0; i < img.spaces.size(); ++i) {
        const auto &sp = img.spaces[i];
        if (sp.owner == 0 && sp.creating_def == cfg.start().current_space.uid) has_home = true;
        own(sp.id, Role::space, i);
        if (cfg.find_space(sp.creating_def) == kNoDef || cfg.find_space(sp.active_def) == kNoDef)
            malformed("Runtime Space definition is missing.");
        if (!addrs.insert_or_assign({sp.owner, sp.creating_def}, static_cast<std::uint32_t>(i)))
            malformed("Runtime Space addresses must be unique.");
    }

    for (std::size_t i = 0; i < img.jobs.size(); ++i) own(img.jobs[i].id, Role::job, i);

    if (img.current_space != 0 && !has_home)
        malformed("Started world requires its canonical global home Space.");
    if (img.current_space == 0) {
        if (!img.spaces.empty() || !img.items.empty() || !img.jobs.empty() || img.previous_space != 0)
            malformed("Only an empty unstarted world can omit current Space.");
    } else if (!find_role(img.current_space, Role::space)) {
        malformed("Current Space is not initialized.");
    }
    if (img.previous_space != 0 && !find_role(img.previous_space, Role::space))
        malformed("Previous Space is not initialized.");

    // Cycle check in inventory ownership graph.
    std::vector<std::uint8_t> color(img.spaces.size(), 0);
    std::vector<std::size_t> path;
    for (std::size_t first = 0; first < img.spaces.size(); ++first) {
        if (color[first] == 2) continue;
        path.clear();
        std::size_t cur = first;
        while (color[cur] != 2) {
            if (color[cur] == 1) malformed("Inventory ownership contains a cycle.");
            color[cur] = 1;
            path.push_back(cur);
            const Identity owner = img.spaces[cur].owner;
            if (owner == 0) break;
            const auto item_idx = find_role(owner, Role::item);
            if (!item_idx) malformed("Inventory Space owner is missing.");
            const auto parent_sp = find_role(img.items[*item_idx].location.space, Role::space);
            if (!parent_sp) malformed("Item Space is not initialized.");
            cur = *parent_sp;
        }
        for (std::size_t v : path) color[v] = 2;
    }

    // Collect typed WorldIssues.
    std::vector<WorldIssue> issues;
    for (const auto &it : img.items) {
        if (it.counters) {
            std::unordered_set<Uid> seen_c;
            for (const auto &c : *it.counters) {
                const bool known = cfg.find_counter(c.uid) != kNoDef;
                if (!known || !c.state.bounds.admits(c.state.value))
                    issues.emplace_back(CounterIssue{it.id, c.uid, known});
                if (!seen_c.insert(c.uid).second) malformed("Counter receipt UID is duplicated.");
            }
        }
        const auto &def = cfg.item(cfg.find_item(it.def_uid));
        if (!def.intervals) malformed(def.intervals.error().message.c_str());
        const auto &timers = *def.intervals;
        bool bad_phase = it.schedule && it.schedule->size() != timers.size();
        std::unordered_map<Uid, std::uint64_t> phases;
        if (it.schedule) {
            for (const auto &ph : *it.schedule) {
                if (!phases.emplace(ph.uid, ph.remaining_ms).second) bad_phase = true;
            }
        }
        for (const auto &tm : timers) {
            if (!tm.uid) malformed(tm.uid.error().message.c_str());
            if (!tm.period_ms) malformed(tm.period_ms.error().message.c_str());
            const std::uint64_t period = *tm.period_ms;
            if (period < kStepMs || period > kMaxSafeInt) malformed("Interval period is outside its domain.");
            if (!it.schedule) continue;
            const auto found = phases.find(*tm.uid);
            if (found == phases.end() || found->second == 0 || found->second > period) bad_phase = true;
        }
        if (timers.empty() && it.schedule)
            issues.emplace_back(ScheduleIssue{it.id, ScheduleIssueReason::unexpected});
        else if (!timers.empty() && !it.schedule)
            issues.emplace_back(ScheduleIssue{it.id, ScheduleIssueReason::missing});
        else if (bad_phase)
            issues.emplace_back(ScheduleIssue{it.id, ScheduleIssueReason::invalid_phase});
    }

    if (img.atmospheres) {
        std::unordered_set<Identity> seen_at;
        for (const auto &at : *img.atmospheres) {
            bool ok = find_role(at.space_id, Role::space).has_value() && cfg.find_atmosphere(at.target_uid) != kNoDef;
            if (at.transition) {
                const auto &tr = *at.transition;
                ok = ok && cfg.find_atmosphere(tr.from_uid) != kNoDef && std::isfinite(tr.duration) &&
                     tr.duration > 0.0 && tr.duration <= 1440.0 && std::isfinite(tr.elapsed) &&
                     tr.elapsed >= 0.0 && tr.elapsed < tr.duration;
            }
            if (!ok) issues.emplace_back(AtmosphereIssue{at.space_id});
            if (!seen_at.insert(at.space_id).second) malformed("Atmosphere Space is duplicated.");
        }
    }

    if (img.playlist_uid != 0 && cfg.find_playlist(img.playlist_uid) == kNoDef)
        issues.emplace_back(PlaylistIssue{img.playlist_uid});

    {
        std::unordered_set<Identity> job_owners;
        for (const auto &jb : img.jobs) {
            const auto oi = find_role(jb.owner, Role::item);
            if (!oi) {
                issues.emplace_back(JobReferenceIssue{jb.id, jb.owner, {}});
            } else {
                const DefIdx item_idx = cfg.find_item(img.items[*oi].def_uid);
                if (cfg.find_recipe(item_idx, jb.recipe) == kNoDef)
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
    for (std::size_t i = 0; i < img.items.size(); ++i) {
        const auto &it = img.items[i];
        const auto [cell, inserted] = cells.emplace(it.location, CellEntry{i});
        if (!inserted) {
            if (cell->second.conflict == std::numeric_limits<std::size_t>::max()) {
                cell->second.conflict = conflicts.size();
                conflicts.push_back({cell->second.first, {img.items[cell->second.first].id, it.id}});
            } else {
                conflicts[cell->second.conflict].items.push_back(it.id);
            }
        }
        const auto sp_idx = find_role(it.location.space, Role::space);
        if (!sp_idx) malformed("Item Space is not initialized.");
        const DefIdx sdef = cfg.find_space(img.spaces[*sp_idx].active_def);
        if (sdef == kNoDef || !cfg.space(sdef).contains(it.location.x, it.location.y))
            issues.emplace_back(LocationIssue{it.id, it.location});
    }
    std::ranges::sort(conflicts, {}, &Conflict::first);
    for (auto &c : conflicts)
        issues.emplace_back(OccupiedLocationIssue{std::move(c.items), img.items[c.first].location});
    if (!issues.empty()) throw Failure(std::move(issues));
}

}
