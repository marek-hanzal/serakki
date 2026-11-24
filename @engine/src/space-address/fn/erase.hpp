#pragma once

#include "space-address/fn/hash.hpp"
#include "space-address/schema/entry.hpp"
#include "space-address/schema/index.hpp"
#include "space-address/schema/key.hpp"

#include <cstddef>
#include <vector>

namespace serakki::space::address {

    /*
     * Removes an address when its Space retires. Returns whether it was
     * present. Entries that probed past the vacated bucket move back as needed
     * so a lookup can still stop at the first empty bucket.
     */
    inline bool erase(Index &index, Key key) noexcept {
        if (index.buckets.empty()) {
            return false;
        }
        const std::size_t mask = index.buckets.size() - 1;
        std::size_t hole = hash(key) & mask;
        for (;;) {
            if (!index.buckets[hole].occupied) {
                return false;
            }
            if (index.buckets[hole].key == key) {
                break;
            }
            hole = (hole + 1) & mask;
        }
        --index.count;
        std::size_t current = (hole + 1) & mask;
        while (index.buckets[current].occupied) {
            const std::size_t ideal = hash(index.buckets[current].key) & mask;
            /* Move this entry only if its probe path includes the hole. */
            if (((current - ideal) & mask) >= ((current - hole) & mask)) {
                index.buckets[hole] = index.buckets[current];
                hole = current;
            }
            current = (current + 1) & mask;
        }
        index.buckets[hole].occupied = false;
        return true;
    }

} // namespace serakki::space::address
