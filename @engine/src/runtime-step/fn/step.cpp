#include "runtime/service/runtime.hpp"

#include "identity/schema/identity.hpp"
#include "clock/fn/step.hpp"
#include "clock/schema/clock.hpp"
#include "kernel/types.hpp"
#include "runtime-step/schema/phase.hpp"
#include "runtime/schema/header.hpp"

namespace serakki::runtime {

using neon::kStepMs;
using serakki::identity::Identity;

Identity Runtime::begin_step() {
    log_header();
    header_.time = serakki::clock::step(header_.time);
    header_.step_cutoff = identity_cursor_;
    header_.step_phase = step::Phase::jobs;
    header_.timer_frontier = 0;
    dirty_ = true;
    return header_.step_cutoff;
}

void Runtime::advance_job_timeline() {
    log_header();
    header_.job_timeline_ms += kStepMs;
    dirty_ = true;
}

void Runtime::begin_intervals() {
    log_header();
    header_.step_phase = step::Phase::intervals;
    header_.timer_timeline_ms += kStepMs;
    header_.timer_frontier = 0;
    dirty_ = true;
}

void Runtime::begin_atmospheres() {
    log_header();
    header_.step_phase = step::Phase::atmospheres;
    header_.timer_frontier = header_.step_cutoff;
}

void Runtime::finish_step() {
    log_header();
    header_.step_phase = step::Phase::idle;
    header_.step_cutoff = 0;
    header_.timer_frontier = 0;
}

}
