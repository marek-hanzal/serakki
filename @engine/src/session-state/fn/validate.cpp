/* long-file: 273 lines; validates one snapshot by cross-checking Spaces, Items, Jobs and their owners. */
#include "session-state/fn/validate.hpp"

#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "atmosphere-state/schema/atmosphere_transition_state.hpp"
#include "atmosphere/fn/find.hpp"
#include "board-location/schema/location.hpp"
#include "clock/constant/day_ms.hpp"
#include "config/schema/config.hpp"
#include "counter-state/schema/counter_state.hpp"
#include "counter/fn/contains.hpp"
#include "counter/fn/find.hpp"
#include "counter/schema/value.hpp"
#include "definition/schema/index.hpp"
#include "definition/schema/reference.hpp"
#include "error/fn/make.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "flat-map/fn/edit.hpp"
#include "identity/schema/identity.hpp"
#include "integer/constant/max_safe.hpp"
#include "interval/schema/definition.hpp"
#include "interval/schema/definitions.hpp"
#include "item-state/schema/item_counter_state.hpp"
#include "item-state/schema/item_interval_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "item/fn/find.hpp"
#include "item/schema/catalog.hpp"
#include "item/schema/definition.hpp"
#include "job-state/schema/job_state.hpp"
#include "playlist/schema/catalog.hpp"
#include "recipe/fn/find.hpp"
#include "session-state/fn/find.hpp"
#include "session-state/fn/locations.hpp"
#include "session-state/schema/issue.hpp"
#include "session-state/schema/role.hpp"
#include "session-state/schema/state.hpp"
#include "slot/schema/slot.hpp"
#include "space-address/fn/insert_or_assign.hpp"
#include "space-address/fn/reserve.hpp"
#include "space-address/schema/index.hpp"
#include "space-address/schema/key.hpp"
#include "space-state/schema/space_state.hpp"
#include "space/fn/find.hpp"
#include "start/schema/definition.hpp"
#include "uid/schema/uid.hpp"

#include <cstddef>
#include <cstdint>
#include <optional>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

namespace serakki::session::state {

    using serakki::config::Config;

    namespace {

        using serakki::definition::kNoIndex;
        using serakki::error::FailureField;
        using serakki::error::WireErrorCode;
        using serakki::identity::Identity;
        using serakki::integer::kMaxSafe;
        using serakki::uid::Uid;

        [[noreturn]] void malformed(const char *msg) {
            throw error::make(WireErrorCode::invalid_runtime, msg);
        }

    } // namespace

    void validate(const State &state, const Config &config) {
        Roles roles;
        flat_map::reserve(roles, state.items.size() * 2 + state.spaces.size() + state.jobs.size() + 8);

        auto own = [&](Identity id, Role::Kind kind, std::size_t row_index) {
            if (id == 0 || id > kMaxSafe ||
                !flat_map::try_emplace(roles, id, Role{kind, static_cast<std::uint32_t>(row_index)})) {
                malformed("Live runtime identities must be unique positive safe integers.");
            }
        };

        for (std::size_t i = 0; i < state.items.size(); ++i) {
            const auto &it = state.items[i];
            if (serakki::item::find(config.items, it.def_uid) == kNoIndex) {
                throw error::make(
                    WireErrorCode::item_not_found,
                    {{FailureField::item_uid, it.def_uid}},
                    "Runtime Item definition is missing."
                );
            }
            own(it.id, Role::Kind::item, i);
            own(it.revision, Role::Kind::revision, i);
            if (it.hold) {
                own(it.hold, Role::Kind::hold, i);
            }
        }

        bool has_home = false;
        serakki::space::address::Index space_addresses;
        serakki::space::address::reserve(space_addresses, state.spaces.size());
        for (std::size_t i = 0; i < state.spaces.size(); ++i) {
            const auto &sp = state.spaces[i];
            if (sp.owner == 0 && sp.creating_def == config.start.current_space.uid) {
                has_home = true;
            }
            own(sp.id, Role::Kind::space, i);
            if (serakki::space::find(config.spaces, sp.creating_def) == kNoIndex ||
                serakki::space::find(config.spaces, sp.active_def) == kNoIndex) {
                malformed("Runtime Space definition is missing.");
            }
            const bool unique_address = serakki::space::address::insert_or_assign(
                space_addresses,
                {sp.owner, sp.creating_def},
                static_cast<serakki::slot::Slot>(i)
            );
            if (!unique_address) {
                malformed("Runtime Space addresses must be unique.");
            }
        }

        for (std::size_t i = 0; i < state.jobs.size(); ++i) {
            own(state.jobs[i].id, Role::Kind::job, i);
        }

        if (state.current_space != 0 && !has_home) {
            malformed("Started world requires its canonical global home Space.");
        }
        if (state.current_space == 0) {
            if (!state.spaces.empty() || !state.items.empty() || !state.jobs.empty() || state.previous_space != 0) {
                malformed("Only an empty unstarted world can omit current Space.");
            }
        } else if (!find(roles, state.current_space, Role::Kind::space)) {
            malformed("Current Space is not initialized.");
        }
        if (state.previous_space != 0 && !find(roles, state.previous_space, Role::Kind::space)) {
            malformed("Previous Space is not initialized.");
        }

        // Cycle check in inventory ownership graph.
        std::vector<std::uint8_t> color(state.spaces.size(), 0);
        std::vector<std::size_t> path;
        for (std::size_t first = 0; first < state.spaces.size(); ++first) {
            if (color[first] == 2) {
                continue;
            }
            path.clear();
            std::size_t cur = first;
            while (color[cur] != 2) {
                if (color[cur] == 1) {
                    malformed("Inventory ownership contains a cycle.");
                }
                color[cur] = 1;
                path.push_back(cur);
                const Identity owner = state.spaces[cur].owner;
                if (owner == 0) {
                    break;
                }
                const auto item_idx = find(roles, owner, Role::Kind::item);
                if (!item_idx) {
                    malformed("Inventory Space owner is missing.");
                }
                const auto parent_sp = find(roles, state.items[*item_idx].location.space, Role::Kind::space);
                if (!parent_sp) {
                    malformed("Item Space is not initialized.");
                }
                cur = *parent_sp;
            }
            for (std::size_t v : path) {
                color[v] = 2;
            }
        }

        std::vector<Issue> issues;
        for (const auto &it : state.items) {
            if (it.counters) {
                std::unordered_set<Uid> seen_c;
                for (const auto &c : *it.counters) {
                    const bool known = serakki::counter::find(config.counters, c.uid) != kNoIndex;
                    if (!known || !serakki::counter::contains(c.state.bounds, c.state.value)) {
                        issues.emplace_back(CounterIssue{it.id, c.uid, known});
                    }
                    if (!seen_c.insert(c.uid).second) {
                        malformed("Counter receipt UID is duplicated.");
                    }
                }
            }
            const auto &def = config.items.entries[serakki::item::find(config.items, it.def_uid)];
            const auto &timers = def.intervals.authored;
            bool bad_phase = it.schedule && it.schedule->size() != timers.size();
            std::unordered_map<Uid, std::uint64_t> phases;
            if (it.schedule) {
                for (const auto &ph : *it.schedule) {
                    if (!phases.emplace(ph.uid, ph.remaining_ms).second) {
                        bad_phase = true;
                    }
                }
            }
            for (const auto &tm : timers) {
                if (!it.schedule) {
                    continue;
                }
                const auto found = phases.find(tm.uid);
                if (found == phases.end() || found->second == 0 || found->second > tm.period_ms) {
                    bad_phase = true;
                }
            }
            if (timers.empty() && it.schedule) {
                issues.emplace_back(ScheduleIssue{it.id, ScheduleIssue::Reason::unexpected});
            } else if (!timers.empty() && !it.schedule) {
                issues.emplace_back(ScheduleIssue{it.id, ScheduleIssue::Reason::missing});
            } else if (bad_phase) {
                issues.emplace_back(ScheduleIssue{it.id, ScheduleIssue::Reason::invalid_phase});
            }
        }

        if (state.atmospheres) {
            const auto &catalog = config.atmospheres;
            std::unordered_set<Identity> seen_at;
            for (const auto &at : *state.atmospheres) {
                bool ok = find(roles, at.space_id, Role::Kind::space).has_value() &&
                          serakki::atmosphere::find(catalog, at.target_uid) != kNoIndex;
                if (at.transition) {
                    const auto &tr = *at.transition;
                    ok = ok && serakki::atmosphere::find(catalog, tr.from_uid) != kNoIndex &&
                         tr.duration_ms <= serakki::clock::kDayMs && tr.elapsed_ms < tr.duration_ms;
                }
                if (!ok) {
                    issues.emplace_back(AtmosphereIssue{at.space_id});
                }
                if (!seen_at.insert(at.space_id).second) {
                    malformed("Atmosphere Space is duplicated.");
                }
            }
        }

        if (state.playlist_uid != 0 && !config.playlists.uids.contains(state.playlist_uid)) {
            issues.emplace_back(PlaylistIssue{state.playlist_uid});
        }

        {
            std::unordered_set<Identity> job_owners;
            for (const auto &jb : state.jobs) {
                const auto oi = find(roles, jb.owner, Role::Kind::item);
                if (!oi) {
                    issues.emplace_back(JobReferenceIssue{jb.id, jb.owner, {}});
                } else {
                    const definition::Index item_idx = serakki::item::find(config.items, state.items[*oi].def_uid);
                    if (serakki::recipe::find(config.recipes, item_idx, jb.recipe) == kNoIndex) {
                        issues.emplace_back(JobReferenceIssue{jb.id, jb.owner, jb.recipe});
                    }
                }
                if (!job_owners.insert(jb.owner).second) {
                    malformed("Job owner has multiple active Jobs.");
                }
                if (jb.duration_ms > kMaxSafe || jb.remaining_ms > jb.duration_ms) {
                    issues.emplace_back(JobTimeIssue{jb.id, jb.duration_ms, jb.remaining_ms});
                }
            }
        }

        locations(state, config.spaces, roles, issues);
        if (!issues.empty()) {
            throw error::make(std::move(issues));
        }
    }

} // namespace serakki::session::state
