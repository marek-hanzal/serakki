#pragma once

#include "identity/schema/identity.hpp"
#include "wire/type/keyed.hpp"
#include "identity/schema/location.hpp"

#include <array>
#include <boost/describe.hpp>
#include <optional>
#include <vector>

// The complete persisted world. Its JavaScript shape is the save format
// (`StateSchema`, `CheckpointSchema`), so members follow it key by key. Counter
// values, game time and atmosphere durations are authored reals.
namespace serakki::inline next {
    struct CounterState {
        double value = 0;
        std::optional<double> min, max;
    };
    BOOST_DESCRIBE_STRUCT(CounterState, (), (value, min, max))

    struct ScheduleState {
        std::uint64_t remaining_ms = 0;
    };
    BOOST_DESCRIBE_STRUCT(ScheduleState, (), (remaining_ms))

    struct StateItem {
        Identity id = 0, revision = 0;
        // Present only in exact snapshots; durable checkpoints omit transient holds.
        std::optional<Identity> item_hold_id;
        Uid item_uid = 0;
        Location location;
        std::optional<Keyed<Uid, CounterState>> counters;
        std::optional<Keyed<Uid, ScheduleState>> schedule;
    };
    BOOST_DESCRIBE_STRUCT(StateItem, (), (id, revision, item_hold_id, item_uid, location, counters, schedule))

    struct SpaceInstance {
        Identity id = 0, owner_id = 0;
        Uid creating_def = 0, active_def = 0;
    };
    BOOST_DESCRIBE_STRUCT(SpaceInstance, (), (id, owner_id, creating_def, active_def))

    struct JobState {
        Identity id = 0, owner_item_id = 0;
        Uid production_uid = 0;
        std::uint64_t duration_ms = 0, remaining_ms = 0;
    };
    BOOST_DESCRIBE_STRUCT(JobState, (), (id, owner_item_id, production_uid, duration_ms, remaining_ms))

    struct AtmosphereTransition {
        Uid from_atmosphere_uid = 0;
        double duration = 0, elapsed = 0;
    };
    BOOST_DESCRIBE_STRUCT(AtmosphereTransition, (), (from_atmosphere_uid, duration, elapsed))

    struct AtmosphereState {
        Uid atmosphere_uid = 0;
        std::optional<AtmosphereTransition> transition;
    };
    BOOST_DESCRIBE_STRUCT(AtmosphereState, (), (atmosphere_uid, transition))

    struct CheatState {
        bool ever_enabled = false, speed_up_gameplay = false;
    };
    BOOST_DESCRIBE_STRUCT(CheatState, (), (ever_enabled, speed_up_gameplay))

    struct State {
        double time = 0;
        std::optional<bool> entry_seen;
        CheatState cheats;
        Identity current_space = 0;
        std::optional<Identity> previous_space;
        std::optional<Uid> current_playlist_uid;
        std::vector<SpaceInstance> spaces;
        std::vector<StateItem> items;
        std::vector<JobState> jobs;
        std::optional<Keyed<Identity, AtmosphereState>> atmosphere_by_space;
    };
    BOOST_DESCRIBE_STRUCT(
        State,
        (),
        (time, entry_seen, cheats, current_space, previous_space, current_playlist_uid, spaces, items, jobs, atmosphere_by_space)
    )

    struct Checkpoint {
        std::uint64_t sequence = 0;
        Identity identity_cursor = 0;
        std::array<std::uint32_t, 4> random{};
        State state;
    };
    BOOST_DESCRIBE_STRUCT(Checkpoint, (), (sequence, identity_cursor, random, state))
} // namespace serakki::inline next
