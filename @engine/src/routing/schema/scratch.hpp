#pragma once

#include "routing/schema/queue_entry.hpp"

#include <array>

namespace serakki::routing {

/*
 * Workspace reused by the move executor across route searches. The queue
 * holds at most one entry per cell of a 64×64 Board without allocating.
 */
struct Scratch {
    /*
     * Search frontier storage. Each search starts with an empty logical queue
     * and writes its entries before reading them.
     */
    std::array<QueueEntry, 4096> queue{};
};

}
