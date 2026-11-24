#pragma once

#include "production-input/schema/claim.hpp"
#include "production-input/schema/index.hpp"
#include "production-input/schema/request.hpp"
#include "production-input/schema/source.hpp"

#include <cstdint>
#include <vector>

namespace serakki::production::input {

    /*
     * Reusable material matching storage shared by Production and projections
     * in one Session. The vectors retain capacity across Recipes and reads.
     */
    struct Scratch {
        /*
         * Eligible Items sorted by distance, row, column, then identity.
         */
        std::vector<Source> sources;

        /*
         * Source indices in preference order, grouped by the input they match.
         */
        std::vector<std::uint32_t> candidates;

        /*
         * Candidate ranges and search state in authored input order.
         */
        std::vector<Request> requests;

        /*
         * Assigned input index for each source, or kAbsent.
         */
        std::vector<Index> owners;

        /*
         * Processing order that gives smaller candidate ranges priority.
         */
        std::vector<Index> order;

        /*
         * Breadth-first queue for one reassignment search.
         */
        std::vector<Index> pending;

        /*
         * Complete selection returned by allocate. It clears this buffer at each attempt.
         */
        std::vector<Claim> claims;

        /*
         * Stamp of the current reassignment search. Wrapping clears prior visits.
         */
        std::uint32_t stamp = 0;
    };

} // namespace serakki::production::input
