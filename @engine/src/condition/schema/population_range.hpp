#pragma once

#include "query/schema/query.hpp"

#include <cstdint>
#include <optional>

namespace serakki::condition {

    /* Bounds on the number of Items matching one population query. */
    struct PopulationRange {
        /* Which Items to count and how far from the origin to search. */
        query::Query query{};

        /* Inclusive minimum count, when supplied. */
        std::optional<std::uint64_t> minimum;

        /* Inclusive maximum count, when supplied. */
        std::optional<std::uint64_t> maximum;
    };

} // namespace serakki::condition
