#pragma once

#include "space-address/fn/rehash.hpp"
#include "space-address/schema/entry.hpp"
#include "space-address/schema/index.hpp"

#include <bit>
#include <cstddef>
#include <vector>

namespace serakki::space::address {

    /*
     * Preallocates for the expected number of addresses during snapshot
     * validation so inserting that many entries can proceed without growth.
     */
    inline void reserve(Index &index, std::size_t expected_count) {
        if (expected_count == 0) {
            return;
        }
        std::size_t capacity = std::bit_ceil(expected_count * 2);
        if (capacity < 16) {
            capacity = 16;
        }
        if (capacity > index.buckets.size()) {
            rehash(index, capacity);
        }
    }

} // namespace serakki::space::address
