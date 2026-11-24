#pragma once

#include "identity/schema/identity.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::simulation {

    /* Starts a Tick and captures the identity cutoff for eligible work. */
    serakki::identity::Identity begin_step(serakki::session::Session &session);

    /* Credits one Tick to the clock for Jobs without Run while. */
    void advance_job_timeline(serakki::session::Session &session);

    /* Advances the Interval horizon and resets the owner frontier. */
    void begin_intervals(serakki::session::Session &session);

    /* Closes the Interval owner frontier before processing Atmosphere blends. */
    void begin_atmospheres(serakki::session::Session &session);

    /* Returns the phase and cutoffs to their idle values. */
    void finish_step(serakki::session::Session &session);

} // namespace serakki::simulation
