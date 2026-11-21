#pragma once

#include "uid/schema/uid.hpp"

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
     * Total duration of the blend in game minutes. An active blend has a
     * positive duration, up to one game day.
     */
    double duration = 0.0;

    /**
     * Game minutes advanced by accepted simulation steps since the blend
     * started. The renderer uses elapsed divided by duration for the front's
     * position. Reaching duration settles the blend.
     */
    double elapsed = 0.0;
};

}
