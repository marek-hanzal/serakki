#include "simulation/fn/step.hpp"
#include "session/schema/session.hpp"
#include "undo/fn/journal.hpp"

#include "clock/fn/step.hpp"
#include "clock/schema/clock.hpp"
#include "identity/schema/identity.hpp"
#include "session/schema/header.hpp"
#include "simulation/constant/step_ms.hpp"
#include "simulation/schema/phase.hpp"

namespace serakki::simulation {

    using serakki::identity::Identity;
    using serakki::simulation::kStepMs;

    Identity begin_step(serakki::session::Session &session) {
        serakki::undo::log(session.journal, session.header);
        session.header.time = serakki::clock::step(session.header.time);
        session.header.step_cutoff = session.identity_cursor;
        session.header.step_phase = simulation::Phase::jobs;
        session.header.timer_frontier = 0;
        session.dirty = true;
        return session.header.step_cutoff;
    }

    void advance_job_timeline(serakki::session::Session &session) {
        serakki::undo::log(session.journal, session.header);
        session.header.job_timeline_ms += kStepMs;
        session.dirty = true;
    }

    void begin_intervals(serakki::session::Session &session) {
        serakki::undo::log(session.journal, session.header);
        session.header.step_phase = simulation::Phase::intervals;
        session.header.timer_timeline_ms += kStepMs;
        session.header.timer_frontier = 0;
        session.dirty = true;
    }

    void begin_atmospheres(serakki::session::Session &session) {
        serakki::undo::log(session.journal, session.header);
        session.header.step_phase = simulation::Phase::atmospheres;
        session.header.timer_frontier = session.header.step_cutoff;
    }

    void finish_step(serakki::session::Session &session) {
        serakki::undo::log(session.journal, session.header);
        session.header.step_phase = simulation::Phase::idle;
        session.header.step_cutoff = 0;
        session.header.timer_frontier = 0;
    }

} // namespace serakki::simulation
