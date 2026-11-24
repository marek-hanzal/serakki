#pragma once

#include "flat-map/fn/hash.hpp"
#include "flat-map/schema/map.hpp"

#include <cstddef>
#include <type_traits>
#include <utility>

namespace serakki::flat_map {

    /*
     * Looks up a live key. An empty bucket ends the probe and yields nullptr.
     * A returned pointer refers to the value in its current bucket. Growth,
     * erasure and clearing can invalidate the borrow.
     */
    template <typename Key, typename Value, Key EmptyKey>
    [[nodiscard]] const Value *find(const Map<Key, Value, EmptyKey> &map, std::type_identity_t<Key> key) noexcept {
        if (map.buckets.empty() || key == EmptyKey) {
            return nullptr;
        }
        const std::size_t mask = map.buckets.size() - 1;
        std::size_t index = detail::hash(key) & mask;
        for (;;) {
            const auto &bucket = map.buckets[index];
            if (bucket.key == key) {
                return &bucket.value;
            }
            if (bucket.key == EmptyKey) {
                return nullptr;
            }
            index = (index + 1) & mask;
        }
    }

    /*
     * Borrows a mutable value from a mutable map, for edits that keep the key
     * and its position in the probe chain.
     */
    template <typename Key, typename Value, Key EmptyKey>
    [[nodiscard]] Value *find(Map<Key, Value, EmptyKey> &map, std::type_identity_t<Key> key) noexcept {
        return const_cast<Value *>(find(std::as_const(map), key));
    }

} // namespace serakki::flat_map
