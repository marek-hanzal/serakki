#pragma once

#include "clock/schema/clock.hpp"
#include "identity/schema/identity.hpp"
#include "simulation/schema/phase.hpp"
#include "time/schema/milliseconds.hpp"
#include "uid/schema/uid.hpp"

namespace serakki::session {

    /*
     * Scalar world and simulation state captured together by the undo journal.
     * An undo entry can restore time, navigation and the active phase without
     * rebuilding live Items, Spaces or Jobs.
     */
    struct Header {
        /* Time of day for Conditions and daily Atmosphere phases. */
        serakki::clock::Clock time{};

        /* Navigation history and current audio selection. */
        serakki::identity::Identity current_space = 0;
        serakki::identity::Identity previous_space = 0;
        serakki::uid::Uid playlist_uid = 0;
        bool has_atmosphere_map = false;

        /* Independent horizons for the Job and Interval schedules. */
        serakki::time::Milliseconds job_timeline_ms = 0;
        serakki::time::Milliseconds timer_timeline_ms = 0;

        /*
         * The step phases only process work issued by the cutoff. During Interval
         * processing the frontier tracks which owners' turns have already begun.
         */
        simulation::Phase step_phase = simulation::Phase::idle;
        serakki::identity::Identity step_cutoff = 0;
        serakki::identity::Identity timer_frontier = 0;
    };

} // namespace serakki::session
