#pragma once

#include "identity/schema/identity.hpp"
#include "atmosphere-state/schema/atmosphere_state.hpp"
#include "item-state/schema/item_state.hpp"
#include "job-state/schema/job_state.hpp"
#include "kernel/clock.hpp"
#include "uid/schema/uid.hpp"
#include "space-state/schema/space_state.hpp"

#include <optional>
#include <vector>

namespace serakki::world::state {

/**
 * Gameplay state of one World at a save or validation boundary. Checkpoint
 * readers and live-world validation assemble the same values to check how
 * instances refer to one another and to definitions in Config.
 *
 * During restore, hydrate_world creates the Spaces, places their Items and
 * reinstates Jobs and Atmosphere overrides. World rebuilds its slot lookups,
 * Board occupancy and scheduling indexes from these values. AdmittedCheckpoint
 * carries the sequence, identity cursor and random state alongside this data.
 */
struct WorldState {
    /**
     * Shared time of day, expressed in game minutes since midnight. Restoring
     * the clock preserves the time used by Rules and Atmosphere phase sampling.
     */
    neon::Clock time{};

    /**
     * Whether the player has acknowledged entry for this save. The Game uses
     * it to skip the entry tutorial and introduction when reopening the save.
     */
    bool entry_seen = false;

    /**
     * Records whether Cheat mode has ever been enabled for this save. It
     * preserves that history across sessions with different cheat permissions.
     */
    bool cheats_ever_enabled = false;

    /**
     * Saved Speed Up option. While Cheat mode is enabled, the Game Worker
     * uses it to select the configured multiplier for automatic simulation.
     */
    bool speed_up = false;

    /**
     * Runtime ID of the Space currently selected for navigation and Board
     * presentation. Zero denotes an empty, unstarted World.
     */
    identity::Identity current_space = 0;

    /**
     * Runtime ID of the last Space left by committed navigation. It preserves
     * the destination of authored Previous operations across restore. Zero
     * denotes the absence of a Previous destination.
     */
    identity::Identity previous_space = 0;

    /**
     * UID of the selected background playlist. It lets audio resume the
     * selection made during play. Zero selects silence.
     */
    serakki::uid::Uid playlist_uid = 0;

    /**
     * Initialized global and Item-owned Spaces in World order. Import
     * restores their identities, Inventory bindings and active Board layouts
     * before placing Items into them.
     */
    std::vector<space::state::SpaceState> spaces;

    /**
     * Live Items in World order, with identities, revisions, definition UIDs,
     * Board locations, Counters and Interval progress. Locations rebuild
     * Board occupancy. Saved Interval progress rebuilds timer deadlines.
     * Live validation also captures interaction holds, which are ephemeral.
     */
    std::vector<item::state::ItemState> items;

    /**
     * Already-paid Production runs in World order. Once their Item owners
     * exist, import schedules each run from its saved remaining work.
     */
    std::vector<job::state::JobState> jobs;

    /**
     * Per-Space Atmosphere overrides and unfinished visual transitions.
     * Restore reinstalls both the selected environment and its blend progress.
     * The optional preserves the presence of the checkpoint's override map,
     * including an explicitly present map with zero entries.
     */
    std::optional<std::vector<atmosphere::state::AtmosphereState>> atmospheres;
};

}
