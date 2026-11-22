#pragma once

#include <cstdint>

namespace serakki::routing {

/*
 * A cell waiting to be expanded by the breadth-first search. Carrying its
 * first step lets routing return a hop without storing or retracing a path.
 */
struct QueueEntry {
    /*
     * Cell queued for expansion, packed as y * 64 + x for Boards up to 64×64.
     */
    std::uint16_t cell = 0;

    /*
     * First cell reached from the origin along this path, packed the same way.
     */
    std::uint16_t first_step = 0;
};

}
