#pragma once

#include "space-address/fn/hash.hpp"
#include "space-address/schema/entry.hpp"
#include "space-address/schema/index.hpp"
#include "space-address/schema/key.hpp"

#include <cstddef>
#include <vector>

namespace serakki::space::address {

    /*
     * Relocates occupied entries when the table grows. The capacity supplied
     * by reserve or insertion is a power of two with room for all entries.
     */
    inline void rehash(Index &index, std::size_t capacity) {
        std::vector<Entry> buckets(capacity);
        const std::size_t mask = capacity - 1;
        for (const auto &entry : index.buckets) {
            if (!entry.occupied) {
                continue;
            }
            std::size_t bucket = hash(entry.key) & mask;
            while (buckets[bucket].occupied) {
                bucket = (bucket + 1) & mask;
            }
            buckets[bucket] = entry;
        }
        index.buckets.swap(buckets);
    }

} // namespace serakki::space::address
