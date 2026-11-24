#pragma once

#include "board/constant/max_dimension.hpp"
#include "routing/schema/queue_entry.hpp"

#include <array>

namespace serakki::routing {

    /*
     * Workspace reused by the move executor across route searches. The queue
     * holds at most one entry per cell of the largest Board without allocating.
     */
    struct Scratch {
        /*
         * Search frontier storage. Each search starts with an empty logical queue
         * and writes its entries before reading them.
         */
        std::array<QueueEntry, board::kMaxDimension * board::kMaxDimension> queue{};
    };

} // namespace serakki::routing
