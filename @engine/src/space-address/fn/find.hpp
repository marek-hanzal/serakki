#pragma once

#include "slot/schema/slot.hpp"
#include "space-address/fn/hash.hpp"
#include "space-address/schema/entry.hpp"
#include "space-address/schema/index.hpp"
#include "space-address/schema/key.hpp"

#include <cstddef>
#include <vector>

namespace serakki::space::address {

    /*
     * Returns the slot at this address, or kNoSlot if the address is absent.
     * Navigation can use the miss to decide whether to initialize the Space.
     */
    [[nodiscard]] inline serakki::slot::Slot find(const Index &index, Key key) noexcept {
        if (index.buckets.empty()) {
            return slot::kNoSlot;
        }
        const std::size_t mask = index.buckets.size() - 1;
        std::size_t bucket = hash(key) & mask;
        for (;;) {
            const auto &entry = index.buckets[bucket];
            if (!entry.occupied) {
                return slot::kNoSlot;
            }
            if (entry.key == key) {
                return entry.slot;
            }
            bucket = (bucket + 1) & mask;
        }
    }

} // namespace serakki::space::address
