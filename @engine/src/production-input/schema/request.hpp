#pragma once

#include "production-input/schema/index.hpp"

#include <cstddef>
#include <cstdint>

namespace serakki::production::input {

    /*
     * One Recipe input in the matching workspace. A contiguous range of
     * candidate sources and the search links allow deterministic reassignment.
     */
    struct Request {
        /*
         * Start of this input's range in Scratch::candidates.
         */
        std::size_t candidate_begin = 0;

        /*
         * Number of candidate sources in that range.
         */
        std::size_t candidate_count = 0;

        /*
         * Required number of distinct Items.
         */
        std::uint64_t quantity = 0;

        /*
         * Number of sources currently assigned to this input.
         */
        std::uint64_t assigned = 0;

        /*
         * Search stamp that marks when this input has already been visited.
         */
        std::uint32_t visited_stamp = 0;

        /*
         * Previous input that receives this one's source during reassignment.
         */
        Index previous_request = kAbsent;

        /*
         * Source index passed to previous_request if a replacement is found.
         */
        std::uint32_t through_source = 0;
    };

} // namespace serakki::production::input
