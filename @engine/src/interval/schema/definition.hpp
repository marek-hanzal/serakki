#pragma once

#include "outcome/schema/program_index.hpp"
#include "time/schema/milliseconds.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::interval {

    /*
     * Compiled Interval shared by every instance of its owning Item. Each
     * live instance has its own deadline and evaluates this Outcome at a pulse.
     */
    struct Definition {
        /* Authored UID used to associate a checkpoint phase with this Interval. */
        uid::Uid uid = 0;

        /* Simulation time between pulses, at least one whole simulation step. */
        time::Milliseconds period_ms = 0;

        /* Index of the compiled Outcome program, including its optional Condition. */
        serakki::outcome::ProgramIndex outcome = serakki::outcome::kNoProgram;

        /*
         * Position in the owning Item's UID-ordered deadline list. Undo stores
         * this same position when it journals a deadline change.
         */
        std::uint16_t deadline_slot = 0;
    };

} // namespace serakki::interval
