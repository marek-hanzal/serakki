#pragma once

#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "clock/schema/clock.hpp"
#include "identity/schema/identity.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-state/schema/job_state.hpp"
#include "space-state/schema/space_state.hpp"
#include "uid/schema/uid.hpp"

#include <optional>
#include <vector>

namespace serakki::session::state {

    /*
     * Gameplay values of one Session at a save or validation boundary.
     * Checkpoint decoding assembles these values to check how instances refer
     * to one another and to definitions in Config; engine tests capture the
     * same values from a live Session.
     *
     * On restore, session::restore creates the Spaces, places their Items and
     * reinstates Jobs and Atmosphere overrides. Session rebuilds its slot lookups,
     * Board occupancy and scheduling indexes from these values. Checkpoint
     * carries the sequence, identity cursor and random state alongside this data.
     */
    struct State {
        /*
         * Shared time of day, expressed in game milliseconds since midnight. Restoring
         * the clock preserves the time used by Rules and Atmosphere phase sampling.
         */
        serakki::clock::Clock time{};

        /*
         * Session ID of the Space currently selected for navigation and Board
         * presentation. Zero denotes an empty, unstarted Session.
         */
        identity::Identity current_space = 0;

        /*
         * Session ID of the last Space left by committed navigation. It preserves
         * the destination of authored Previous operations across restore. Zero
         * denotes the absence of a Previous destination.
         */
        identity::Identity previous_space = 0;

        /*
         * UID of the selected background playlist. It lets audio resume the
         * selection made during play. Zero selects silence.
         */
        serakki::uid::Uid playlist_uid = 0;

        /*
         * Initialized global and Item-owned Spaces in Session traversal order. Import
         * restores their identities, Inventory bindings and active Board layouts
         * before placing Items into them.
         */
        std::vector<serakki::space::state::SpaceState> spaces;

        /*
         * Live Items in Session traversal order. Each entry carries its identity,
         * revision, definition UID, Board location, Counters and Interval progress.
         * Restore uses locations and Interval progress to rebuild Board occupancy
         * and timer deadlines. A live capture also carries interaction holds.
         */
        std::vector<serakki::item::state::ItemState> items;

        /*
         * Already-paid Production runs in Session traversal order. Import schedules
         * each run from its saved remaining work once its Item owner exists.
         */
        std::vector<serakki::job::state::JobState> jobs;

        /*
         * Per-Space Atmosphere overrides and unfinished visual transitions.
         * Restore reinstalls both the selected environment and its blend progress.
         * The optional preserves the presence of the checkpoint's override map,
         * including an explicitly present map with zero entries.
         */
        std::optional<std::vector<serakki::atmosphere::state::AtmosphereState>> atmospheres;
    };

} // namespace serakki::session::state
