#pragma once

#include "uid/schema/uid.hpp"

#include <cstdint>

namespace serakki::atmosphere::state {

    /**
     * Source and progress of an unfinished Atmosphere blend in one Space. The
     * renderer reveals the selected target from left to right. The saved source
     * and times let World resume from the same position when restoring an
     * AtmosphereState, which supplies the target.
     */
    struct AtmosphereTransitionState {
        /**
         * UID of the Atmosphere shown on the source side of the front. If a
         * new selection interrupts a blend, the previous target is this source.
         */
        serakki::uid::Uid from_uid = 0;

        /**
         * Total duration in whole game milliseconds. An active blend lasts at
         * least one millisecond and at most one game day.
         */
        std::uint32_t duration_ms = 0;

        /**
         * Whole game milliseconds accumulated by accepted simulation steps. The
         * renderer divides elapsed time by duration to place the front. World
         * removes the transition upon reaching its duration.
         */
        std::uint32_t elapsed_ms = 0;
    };

} // namespace serakki::atmosphere::state
