// long-file: 811 lines; cohesive checkpoint admission, world state validation, SKB3 checkpoint reader, hydration, and invariant inspection.
#include "admission/admission.hpp"

#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "error/failure.hpp"
#include "kernel/flat_map.hpp"
#include "config/config.hpp"
#include "config/config_types.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "error/world_issue.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-state/schema/job_state.hpp"
#include "kernel/clock.hpp"
#include "kernel/counter.hpp"
#include "kernel/types.hpp"
#include "protocol/skb3_reader.hpp"
#include "space-state/schema/space_state.hpp"
#include "world-state/schema/world_state.hpp"
#include "world/undo_journal.hpp"
#include "world/world.hpp"
#include "world/world_types.hpp"
#include "identity/schema/identity.hpp"
#include "board-location/schema/location.hpp"
#include "uid/schema/uid.hpp"
#include "slot/schema/slot.hpp"
#include "job-runtime/schema/job_runtime.hpp"

#include <algorithm>
#include <charconv>
#include <cmath>
#include <initializer_list> // IWYU pragma: keep
#include <limits>
#include <optional>
#include <stdexcept>
#include <unordered_map>
#include <unordered_set>
#include <cstddef>
#include <functional>
#include <string>
#include <string_view>
#include <system_error>
#include <utility>
#include <vector>

namespace neon {

using serakki::identity::Identity;
using serakki::uid::Uid;
using serakki::slot::Slot;
using serakki::random::RandomService;

namespace {

using serakki::atmosphere::state::AtmosphereState;
using serakki::atmosphere::state::AtmosphereTransitionState;
using serakki::counter::state::CounterState;
using serakki::item::state::ItemCounterState;
using serakki::item::state::ItemIntervalState;
using serakki::item::state::ItemState;
using serakki::world::state::WorldState;

[[noreturn]] void malformed(const char *msg = "Invalid numeric checkpoint.") {
    throw Failure(WireErrorCode::invalid_runtime, msg);
}

void check_fields(Skb3Val v, std::initializer_list<std::string_view> allowed) {
    if (!v.is_object()) malformed();
    for (const auto f : v) {
        if (std::ranges::find(allowed, f.key()) == allowed.end()) malformed();
    }
}

double read_num(Skb3Val v) {
    if (!v.is_number()) malformed();
    const double d = v.as_number();
    if (!std::isfinite(d)) malformed();
    return d;
}

std::uint64_t read_int(Skb3Val v, bool allow_zero = true) {
    const double d = read_num(v);
    if (d < (allow_zero ? 0.0 : 1.0) || d > static_cast<double>(kMaxSafeInt) || std::trunc(d) != d)
        malformed();
    return static_cast<std::uint64_t>(d);
}

Uid read_def(Skb3Val v) {
    const auto n = read_int(v, false);
    if (n > std::numeric_limits<Uid>::max()) malformed();
    return static_cast<Uid>(n);
}

std::uint64_t read_key(std::string_view text, std::uint64_t max_v) {
    std::uint64_t out = 0;
    const auto [ptr, ec] = std::from_chars(text.data(), text.data() + text.size(), out);
    if (text.empty() || text.front() == '0' || ec != std::errc{} ||
        ptr != text.data() + text.size() || out == 0 || out > max_v)
        malformed();
    return out;
}

CounterVal read_cnum(Skb3Val v) {
    const auto r = CounterVal::admit(read_num(v));
    if (!r) malformed();
    return *r;
}

CounterState read_counter(Skb3Val v) {
    check_fields(v, {"value", "min", "max"});
    CounterState st{read_cnum(v.at("value")), {}};
    if (const auto mn = v.find("min")) {
        st.bounds.min_u = read_cnum(*mn).units;
        st.bounds.mask |= CounterBounds::kHasMin;
    }
    if (const auto mx = v.find("max")) {
        st.bounds.max_u = read_cnum(*mx).units;
        st.bounds.mask |= CounterBounds::kHasMax;
    }
    if (!st.bounds.admits(st.value)) malformed();
    return st;
}

WorldState decode_state(Skb3Val src) {
    check_fields(
        src,
        {"time",
         "entrySeen",
         "cheats",
         "currentSpace",
         "previousSpace",
         "currentPlaylistUid",
         "spaces",
         "items",
         "jobs",
         "atmosphereBySpace"}
    );
    WorldState img;
    const auto t = Clock::admit(read_num(src.at("time")));
    if (!t) malformed();
    img.time = *t;
    img.entry_seen = src.flag("entrySeen", false);
    const auto cheats = src.at("cheats");
    check_fields(cheats, {"everEnabled", "speedUpGameplay"});
    img.cheats_ever_enabled = cheats.at("everEnabled").as_bool();
    img.speed_up = cheats.at("speedUpGameplay").as_bool();
    img.current_space = read_int(src.at("currentSpace"));
    if (const auto prev = src.find("previousSpace")) img.previous_space = read_int(*prev, false);
    if (const auto pl = src.find("currentPlaylistUid")) img.playlist_uid = read_def(*pl);

    const auto sp_arr = src.at("spaces");
    if (!sp_arr.is_array()) malformed();
    img.spaces.reserve(sp_arr.size());
    for (const auto sv : sp_arr) {
        check_fields(sv, {"id", "ownerId", "creatingDef", "activeDef"});
        img.spaces.push_back(
            {read_int(sv.at("id"), false),
             read_int(sv.at("ownerId")),
             read_def(sv.at("creatingDef")),
             read_def(sv.at("activeDef"))}
        );
    }

    const auto it_arr = src.at("items");
    if (!it_arr.is_array()) malformed();
    img.items.reserve(it_arr.size());
    for (const auto iv : it_arr) {
        check_fields(iv, {"id", "revision", "itemHoldId", "itemUid", "location", "counters", "schedule"});
        ItemState ci{};
        ci.id = read_int(iv.at("id"), false);
        ci.revision = read_int(iv.at("revision"), false);
        if (const auto h = iv.find("itemHoldId")) ci.hold = read_int(*h, false);
        ci.def_uid = read_def(iv.at("itemUid"));
        const auto loc = iv.at("location");
        check_fields(loc, {"space", "position"});
        ci.location.space = read_int(loc.at("space"), false);
        const auto pos = loc.at("position");
        check_fields(pos, {"x", "y"});
        ci.location.x = read_int(pos.at("x"));
        ci.location.y = read_int(pos.at("y"));
        if (const auto cs = iv.find("counters")) {
            if (!cs->is_object()) malformed();
            ci.counters.emplace();
            ci.counters->reserve(cs->size());
            for (const auto entry : *cs) {
                ci.counters->push_back(
                    {static_cast<Uid>(read_key(entry.key(), UINT32_MAX)), read_counter(entry)}
                );
            }
            std::ranges::sort(*ci.counters, {}, &ItemCounterState::uid);
        }
        if (const auto sc = iv.find("schedule")) {
            if (!sc->is_object()) malformed();
            ci.schedule.emplace();
            ci.schedule->reserve(sc->size());
            for (const auto entry : *sc) {
                check_fields(entry, {"remainingMs"});
                ci.schedule->push_back(
                    {static_cast<Uid>(read_key(entry.key(), UINT32_MAX)),
                     read_int(entry.at("remainingMs"))}
                );
            }
            std::ranges::sort(*ci.schedule, {}, &ItemIntervalState::uid);
        }
        img.items.push_back(std::move(ci));
    }

    const auto jb_arr = src.at("jobs");
    if (!jb_arr.is_array()) malformed();
    img.jobs.reserve(jb_arr.size());
    for (const auto jv : jb_arr) {
        check_fields(jv, {"id", "ownerItemId", "productionUid", "durationMs", "remainingMs"});
        img.jobs.push_back(
            {read_int(jv.at("id"), false),
             read_int(jv.at("ownerItemId"), false),
             read_def(jv.at("productionUid")),
             read_int(jv.at("durationMs")),
             read_int(jv.at("remainingMs"))}
        );
    }

    if (const auto at = src.find("atmosphereBySpace")) {
        if (!at->is_object()) malformed();
        img.atmospheres.emplace();
        img.atmospheres->reserve(at->size());
        for (const auto entry : *at) {
            check_fields(entry, {"atmosphereUid", "transition"});
            AtmosphereState atmosphere{read_key(entry.key(), kMaxSafeInt), read_def(entry.at("atmosphereUid")), {}};
            if (const auto transition = entry.find("transition")) {
                check_fields(*transition, {"fromAtmosphereUid", "duration", "elapsed"});
                atmosphere.transition = AtmosphereTransitionState{
                    read_def(transition->at("fromAtmosphereUid")),
                    read_num(transition->at("duration")),
                    read_num(transition->at("elapsed")),
                };
            }
            img.atmospheres->push_back(atmosphere);
        }
        std::stable_sort(
            img.atmospheres->begin(),
            img.atmospheres->end(),
            [](const AtmosphereState &first, const AtmosphereState &second) {
                const bool first_is_index = first.space_id < UINT32_MAX;
                const bool second_is_index = second.space_id < UINT32_MAX;
                return first_is_index != second_is_index ? first_is_index
                                                         : (first_is_index && first.space_id < second.space_id);
            }
        );
    }
    return img;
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

} // namespace

AdmittedCheckpoint admit_checkpoint(Skb3Val src, const Config &cfg) {
    try {
        check_fields(src, {"sequence", "identityCursor", "random", "state"});
        const auto seq = read_int(src.at("sequence"));
        const auto cursor = read_int(src.at("identityCursor"));
        const auto rnd = src.at("random");
        if (!rnd.is_array() || rnd.size() != 4) malformed();
        RandomService::Words words{};
        for (std::uint32_t i = 0; i < 4; ++i) {
            const auto encoded_word = read_int(rnd.elem(i));
            if (encoded_word > std::numeric_limits<RandomService::Word>::max()) malformed();
            words[i] = static_cast<RandomService::Word>(encoded_word);
        }
        (void)RandomService(words);
        WorldState img = decode_state(src.at("state"));
        validate_world_state(img, cfg);
        auto check_issued = [&](Identity id) {
            if (id == 0 || id > cursor) malformed();
        };
        for (const auto &sp : img.spaces) check_issued(sp.id);
        for (const auto &it : img.items) {
            check_issued(it.id);
            check_issued(it.revision);
            if (it.hold) check_issued(it.hold);
        }
        for (const auto &jb : img.jobs) check_issued(jb.id);
        return {std::move(img), cursor, seq, words};
    } catch (const Failure &f) {
        if (f.wire_code() == WireErrorCode::invalid_message) malformed();
        throw;
    } catch (const std::invalid_argument &) {
        malformed();
    }
}

AdmittedCheckpoint admit_checkpoint_skb3(Skb3Reader &r, const Config &cfg) {
    auto check_wire = [&]() {
        if (r.failed()) r.require_complete();
    };
    const auto seq = r.safe_int(false);
    const auto cursor = r.safe_int(false);
    RandomService::Words words{};
    bool words_oob = false;
    for (std::uint32_t i = 0; i < 4; ++i) {
        const auto encoded_word = r.safe_int(false);
        if (encoded_word > std::numeric_limits<RandomService::Word>::max()) words_oob = true;
        words[i] = static_cast<RandomService::Word>(encoded_word);
    }

    WorldState img{};
    const std::uint8_t flags = r.flags(0x3FU);
    check_wire();
    img.entry_seen = (flags & 1U) != 0;
    img.cheats_ever_enabled = (flags & 2U) != 0;
    img.speed_up = (flags & 4U) != 0;
    const double raw_time = r.f64();
    img.current_space = r.safe_int(false);
    if (flags & 8U) img.previous_space = r.safe_int(true);
    if (flags & 16U) img.playlist_uid = r.uid();
    check_wire();

    const std::size_t sp_n = r.count(4);
    check_wire();
    img.spaces.reserve(sp_n);
    for (std::size_t i = 0; i < sp_n; ++i) {
        const Identity id = r.safe_int(true);
        const Identity owner = r.safe_int(false);
        const Uid cdef = r.uid();
        const Uid adef = r.uid();
        check_wire();
        img.spaces.push_back({id, owner, cdef, adef});
    }

    bool semantic_bad = words_oob || ((words[0] | words[1] | words[2] | words[3]) == 0);
    const auto admitted_time = Clock::admit(raw_time);
    if (!admitted_time)
        semantic_bad = true;
    else
        img.time = *admitted_time;

    const std::size_t it_n = r.count(7);
    check_wire();
    img.items.reserve(it_n);
    for (std::size_t i = 0; i < it_n; ++i) {
        ItemState ci{};
        ci.id = r.safe_int(true);
        ci.revision = r.safe_int(true);
        const std::uint8_t ifl = r.flags(7U);
        if (ifl & 1U) ci.hold = r.safe_int(true);
        ci.def_uid = r.uid();
        ci.location = r.read_loc();
        check_wire();
        if (ifl & 2U) {
            const std::size_t cn = r.count(3);
            check_wire();
            ci.counters.emplace();
            ci.counters->reserve(cn);
            for (std::size_t j = 0; j < cn; ++j) {
                const Uid cuid = r.uid();
                const std::uint8_t cfl = r.flags(3U);
                const auto val = CounterVal::admit(r.f64());
                CounterState st{val.value_or(CounterVal{}), {}};
                if (!val) semantic_bad = true;
                if (cfl & 1U) {
                    const auto mn = CounterVal::admit(r.f64());
                    if (!mn)
                        semantic_bad = true;
                    else {
                        st.bounds.min_u = mn->units;
                        st.bounds.mask |= CounterBounds::kHasMin;
                    }
                }
                if (cfl & 2U) {
                    const auto mx = CounterVal::admit(r.f64());
                    if (!mx)
                        semantic_bad = true;
                    else {
                        st.bounds.max_u = mx->units;
                        st.bounds.mask |= CounterBounds::kHasMax;
                    }
                }
                check_wire();
                if (!st.bounds.admits(st.value)) semantic_bad = true;
                ci.counters->push_back({cuid, st});
            }
            std::ranges::sort(*ci.counters, {}, &ItemCounterState::uid);
        }
        if (ifl & 4U) {
            const std::size_t sn = r.count(2);
            check_wire();
            ci.schedule.emplace();
            ci.schedule->reserve(sn);
            for (std::size_t j = 0; j < sn; ++j) {
                const Uid suid = r.uid();
                const std::uint64_t rem = r.safe_int(false);
                check_wire();
                ci.schedule->push_back({suid, rem});
            }
            std::ranges::sort(*ci.schedule, {}, &ItemIntervalState::uid);
        }
        img.items.push_back(std::move(ci));
    }

    const std::size_t jb_n = r.count(5);
    check_wire();
    img.jobs.reserve(jb_n);
    for (std::size_t i = 0; i < jb_n; ++i) {
        const Identity jid = r.safe_int(true);
        const Identity owner = r.safe_int(true);
        const Uid rec = r.uid();
        const std::uint64_t dur = r.safe_int(false);
        const std::uint64_t rem = r.safe_int(false);
        check_wire();
        img.jobs.push_back({jid, owner, rec, dur, rem});
    }

    if (flags & 32U) {
        const std::size_t an = r.count(3);
        check_wire();
        img.atmospheres.emplace();
        img.atmospheres->reserve(an);
        for (std::size_t i = 0; i < an; ++i) {
            const Identity space_id = r.safe_int(true);
            const Uid target_uid = r.uid();
            const bool has_transition = r.read_bool();
            std::optional<AtmosphereTransitionState> transition;
            if (has_transition) {
                const Uid from_uid = r.uid();
                const double duration = r.f64();
                const double elapsed = r.f64();
                transition = AtmosphereTransitionState{from_uid, duration, elapsed};
            }
            check_wire();
            img.atmospheres->push_back({space_id, target_uid, transition});
        }
        std::stable_sort(
            img.atmospheres->begin(),
            img.atmospheres->end(),
            [](const AtmosphereState &first, const AtmosphereState &second) {
                const bool first_is_index = first.space_id < UINT32_MAX;
                const bool second_is_index = second.space_id < UINT32_MAX;
                return first_is_index != second_is_index ? first_is_index
                                                         : (first_is_index && first.space_id < second.space_id);
            }
        );
    }

    r.require_complete();
    if (semantic_bad) malformed();

    validate_world_state(img, cfg);
    auto check_issued = [&](Identity id) {
        if (id == 0 || id > cursor) malformed();
    };
    for (const auto &sp : img.spaces) check_issued(sp.id);
    for (const auto &it : img.items) {
        check_issued(it.id);
        check_issued(it.revision);
        if (it.hold) check_issued(it.hold);
    }
    for (const auto &jb : img.jobs) check_issued(jb.id);
    return {std::move(img), cursor, seq, words};
}

void hydrate_world(World &world, const WorldState &img) {
    const auto &cfg = world.config();
    world.set_time(img.time);
    world.set_entry_seen(img.entry_seen);
    world.set_cheats(img.cheats_ever_enabled, img.speed_up);
    world.set_current_space(img.current_space);
    world.set_previous_space(img.previous_space);
    world.set_playlist(img.playlist_uid);
    world.set_has_atmosphere_map(img.atmospheres.has_value());

    for (const auto &sp : img.spaces) {
        const DefIdx active_idx = cfg.find_space(sp.active_def);
        world.import_space(sp.id, sp.owner, sp.creating_def, active_idx, true);
    }

    for (const auto &it : img.items) {
        const DefIdx def_idx = cfg.find_item(it.def_uid);
        const Slot sp_slot = world.find_space(it.location.space);
        ItemCounters counters;
        if (it.counters) {
            counters.reserve(static_cast<std::uint32_t>(it.counters->size()));
            for (const auto &c : *it.counters) {
                counters.push_back({c.uid, cfg.find_counter(c.uid), c.state});
            }
        }
        ItemDeadlines deadlines;
        if (it.schedule) {
            const auto &def = cfg.item(def_idx);
            deadlines.resize(static_cast<std::uint32_t>(def.interval_receipts.size()), 0);
            for (const auto &ph : *it.schedule) {
                for (std::uint32_t rslot = 0; rslot < def.interval_receipts.size(); ++rslot) {
                    if (*(*def.intervals)[def.interval_receipts[rslot]].uid == ph.uid) {
                        deadlines[rslot] = ph.remaining_ms;
                        break;
                    }
                }
            }
        }
        world.import_item(
            it.id,
            it.revision,
            it.hold,
            def_idx,
            it.location,
            sp_slot,
            it.counters.has_value(),
            std::move(counters),
            it.schedule.has_value(),
            std::move(deadlines)
        );
    }

    for (const auto &jb : img.jobs) {
        const Slot owner_slot = world.find_item(jb.owner);
        const DefIdx recipe_idx =
            owner_slot != kNoSlot ? cfg.find_recipe(world.item_def(owner_slot), jb.recipe) : kNoDef;
        world.import_job(jb.id, jb.owner, owner_slot, jb.recipe, recipe_idx, jb.duration_ms, jb.remaining_ms);
    }

    if (img.atmospheres) {
        for (const auto &at : *img.atmospheres) {
            const Slot sp_slot = world.find_space(at.space_id);
            const DefIdx target_idx = cfg.find_atmosphere(at.target_uid);
            if (sp_slot != kNoSlot && target_idx != kNoDef) {
                world.install_atmosphere(sp_slot, target_idx, at.transition);
            }
        }
    }

    world.finalize_import();
    world.clear_dirty();
}

void validate_live_world(const World &world) {
    WorldState img{};
    img.time = world.time();
    img.entry_seen = world.entry_seen();
    img.cheats_ever_enabled = world.cheats_ever_enabled();
    img.speed_up = world.speed_up();
    img.current_space = world.current_space();
    img.previous_space = world.previous_space();
    img.playlist_uid = world.playlist_uid();

    const auto &cfg = world.config();
    for (Slot s = world.first_space(); s != kNoSlot; s = world.next_space(s)) {
        const auto &sp = world.space(s);
        img.spaces.push_back({sp.id, sp.owner_id, sp.creating_def, cfg.space(sp.active_def).uid});
    }
    for (Slot s = world.first_item(); s != kNoSlot; s = world.next_item(s)) {
        img.items.push_back(world.read_item_state(s, true));
    }
    for (Slot s = world.first_job(); s != kNoSlot; s = world.next_job(s)) {
        const auto &jb = world.job(s);
        img.jobs.push_back({jb.id, jb.owner_id, jb.recipe_uid, jb.duration_ms, world.job_remaining_ms(s)});
    }
    if (world.has_atmosphere_map()) {
        img.atmospheres.emplace();
        for (Slot s = world.first_atmo_space(); s != kNoSlot; s = world.next_atmo_space(s)) {
            const auto &sp = world.space(s);
            std::optional<AtmosphereTransitionState> transition;
            if (sp.atmo.from_uid != 0) {
                transition = AtmosphereTransitionState{sp.atmo.from_uid, sp.atmo.duration, sp.atmo.elapsed};
            }
            img.atmospheres->push_back({sp.id, cfg.atmosphere(sp.atmo.target_idx).uid, transition});
        }
    }
    validate_world_state(img, cfg);
}

void inspect_world_invariants(const World &world) {
    validate_live_world(world);
    // Verify spatial grids & population counts match canonical item list.
    const auto &cfg = world.config();
    std::uint32_t counted_items = 0;
    for (Slot s = world.first_item(); s != kNoSlot; s = world.next_item(s)) {
        ++counted_items;
        const auto loc = world.item_loc(s);
        const Slot sp_slot = world.find_space(loc.space);
        if (sp_slot == kNoSlot || world.item_space_slot(s) != sp_slot)
            throw std::logic_error("Item space slot mismatch.");
        if (world.occupant_at(sp_slot, loc.x, loc.y) != s)
            throw std::logic_error("Grid occupant index mismatch.");
    }
    if (counted_items != world.item_count())
        throw std::logic_error("Live item count mismatch.");
    std::uint32_t counted_spaces = 0;
    std::unordered_map<Identity, std::vector<Slot>> expected_owned;
    for (Slot s = world.first_space(); s != kNoSlot; s = world.next_space(s)) {
        ++counted_spaces;
        const auto &sp = world.space(s);
        if (sp.owner_id != 0) expected_owned[sp.owner_id].push_back(s);
        std::uint32_t sp_items = 0;
        for (Slot it = sp.item_head; it != kNoSlot; it = world.next_space_item(it)) ++sp_items;
        if (sp_items != sp.item_count) throw std::logic_error("Space item count mismatch.");
        if (sp.empty_count + sp.item_count != cfg.space(sp.active_def).enabled_cells.size())
            throw std::logic_error("Space empty count mismatch.");
    }
    if (counted_spaces != world.space_count())
        throw std::logic_error("Space count mismatch.");
    if (expected_owned.size() != world.owned_space_owner_count())
        throw std::logic_error("Owned space index owner count mismatch.");
    for (const auto &[owner_id, slots] : expected_owned) {
        std::size_t idx = 0;
        for (Slot s = world.first_owned_space(owner_id); s != kNoSlot; s = world.next_owned_space(s)) {
            if (idx >= slots.size() || slots[idx] != s)
                throw std::logic_error("Owned space index order mismatch.");
            ++idx;
        }
        if (idx != slots.size()) throw std::logic_error("Owned space index length mismatch.");
    }
}

} // namespace neon
