#pragma once

#include "slot/schema/slot.hpp"
#include "space-address/fn/hash.hpp"
#include "space-address/fn/rehash.hpp"
#include "space-address/schema/entry.hpp"
#include "space-address/schema/index.hpp"
#include "space-address/schema/key.hpp"

#include <cstddef>
#include <vector>

namespace serakki::space::address {

    /*
     * Associates an address with a slot. Returns true for a new address and
     * false when replacing an existing entry. State validation uses the result
     * to reject duplicate addresses before those Spaces can enter the Session.
     */
    inline bool insert_or_assign(Index &index, Key key, serakki::slot::Slot slot) {
        if ((index.count + 1) * 10 >= index.buckets.size() * 7) {
            rehash(index, index.buckets.empty() ? 16 : index.buckets.size() * 2);
        }
        const std::size_t mask = index.buckets.size() - 1;
        std::size_t bucket = hash(key) & mask;
        for (;;) {
            auto &entry = index.buckets[bucket];
            if (!entry.occupied) {
                entry = {key, slot, true};
                ++index.count;
                return true;
            }
            if (entry.key == key) {
                entry.slot = slot;
                return false;
            }
            bucket = (bucket + 1) & mask;
        }
    }

} // namespace serakki::space::address
