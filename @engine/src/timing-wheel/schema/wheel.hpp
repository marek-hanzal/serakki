#pragma once

#include "slot/schema/slot_vector.hpp"
#include "timing-wheel/constant/buckets.hpp"
#include "timing-wheel/schema/locator.hpp"

#include <array>
#include <cstdint>
#include <limits>
#include <vector>

namespace serakki::timing::wheel {

    /*
     * Indexes deadlines for one simulation timeline. Jobs schedule their own
     * slots. Intervals schedule each owning Item at its next pulse. Session
     * reconciles this index with the authoritative deadlines after undo.
     */
    struct Wheel {
        /* Ring buckets, followed by the overdue and far-future buckets. */
        std::vector<slot::SlotVector> buckets = std::vector<slot::SlotVector>(kRingSize + 2);

        /* Direct lookup by Session slot, including slots with no deadline. */
        std::vector<Locator> locators;

        /* A set bit marks a nonempty ring bucket so a large time jump can skip empty buckets. */
        std::array<std::uint64_t, kRingSize / 64> nonempty_mask{};

        /* Reused list of scheduled slots while moving the horizon during undo. */
        slot::SlotVector rebucket_scratch;

        /* Count of scheduled slots across the ring and both overflow buckets. */
        std::uint32_t active_count = 0;

        /* Oldest step covered by the ring. Earlier steps are overdue. */
        std::uint64_t horizon_step = 0;

        /*
         * Wake-up step for the next far-bucket scan. Removal can leave it earlier
         * than the earliest remaining far deadline. The scan refreshes it.
         */
        std::uint64_t min_far_step = std::numeric_limits<std::uint64_t>::max();
    };

} // namespace serakki::timing::wheel
