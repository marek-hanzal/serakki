#pragma once

#include "time/schema/milliseconds.hpp"
#include "timing-wheel/constant/buckets.hpp"

#include <cstdint>

namespace serakki::timing::wheel {

    /*
     * Reverse index from one Session slot to its scheduled deadline. A writer
     * uses the two indices to move or erase the entry without searching a bucket.
     */
    struct Locator {
        /* Exact deadline on the owning schedule's simulation timeline. */
        time::Milliseconds deadline_ms = 0;

        /* Position of the slot in its bucket, maintained when another entry moves. */
        std::uint32_t index_in_bucket = 0;

        /* Ring or overflow bucket that contains the slot, or kAbsentBucket. */
        std::uint16_t bucket = kAbsentBucket;
    };

} // namespace serakki::timing::wheel
