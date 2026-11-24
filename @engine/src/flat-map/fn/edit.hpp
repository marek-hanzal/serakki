#pragma once

#include "flat-map/fn/hash.hpp"
#include "flat-map/schema/map.hpp"

#include <bit>
#include <cstddef>
#include <type_traits>
#include <vector>

namespace serakki::flat_map::detail {

    /*
     * Rebuilds the probe chains for a larger power-of-two capacity. The old
     * buckets stay valid until the replacement table is ready.
     */
    template <typename Key, typename Value, Key EmptyKey>
    void rehash(Map<Key, Value, EmptyKey> &map, std::size_t capacity) {
        std::vector<Entry<Key, Value>> next(capacity, Entry<Key, Value>{EmptyKey, Value{}});
        const std::size_t mask = capacity - 1;
        for (const auto &bucket : map.buckets) {
            if (bucket.key == EmptyKey) {
                continue;
            }
            std::size_t index = hash(bucket.key) & mask;
            while (next[index].key != EmptyKey) {
                index = (index + 1) & mask;
            }
            next[index] = bucket;
        }
        map.buckets.swap(next);
    }

    /*
     * Leaves room for the next insertion, then locates the matching key or the
     * free bucket that should receive it. Growth can invalidate borrowed values.
     */
    template <typename Key, typename Value, Key EmptyKey>
    [[nodiscard]] Entry<Key, Value> &insertion_bucket(Map<Key, Value, EmptyKey> &map, std::type_identity_t<Key> key) {
        if ((map.entry_count + 1) * 10 >= map.buckets.size() * 7) {
            rehash(map, map.buckets.empty() ? 16 : map.buckets.size() * 2);
        }
        const std::size_t mask = map.buckets.size() - 1;
        std::size_t index = hash(key) & mask;
        for (;;) {
            auto &bucket = map.buckets[index];
            if (bucket.key == EmptyKey || bucket.key == key) {
                return bucket;
            }
            index = (index + 1) & mask;
        }
    }

} // namespace serakki::flat_map::detail

namespace serakki::flat_map {

    /*
     * Prepares room for bulk insertion. Rounding twice the expected count up to
     * a power of two leaves space between probe chains.
     */
    template <typename Key, typename Value, Key EmptyKey>
    void reserve(Map<Key, Value, EmptyKey> &map, std::size_t expected) {
        if (expected == 0) {
            return;
        }
        std::size_t capacity = std::bit_ceil(expected * 2);
        if (capacity < 16) {
            capacity = 16;
        }
        if (capacity > map.buckets.size()) {
            detail::rehash(map, capacity);
        }
    }

    /*
     * Releases all keys while keeping the allocated buckets available for reuse.
     */
    template <typename Key, typename Value, Key EmptyKey> void clear(Map<Key, Value, EmptyKey> &map) noexcept {
        if (map.entry_count == 0) {
            return;
        }
        for (auto &bucket : map.buckets) {
            bucket.key = EmptyKey;
        }
        map.entry_count = 0;
    }

    /*
     * Stores the value even if the key is already present. Returns true when a
     * new bucket is claimed, which increases the live entry count.
     */
    template <typename Key, typename Value, Key EmptyKey>
    bool insert_or_assign(
        Map<Key, Value, EmptyKey> &map,
        std::type_identity_t<Key> key,
        std::type_identity_t<Value> value
    ) {
        auto &bucket = detail::insertion_bucket(map, key);
        if (bucket.key == EmptyKey) {
            bucket.key = key;
            bucket.value = value;
            ++map.entry_count;
            return true;
        }
        bucket.value = value;
        return false;
    }

    /*
     * Claims a bucket for a new key and returns true. A duplicate keeps its
     * existing value and returns false.
     */
    template <typename Key, typename Value, Key EmptyKey>
    bool try_emplace(Map<Key, Value, EmptyKey> &map, std::type_identity_t<Key> key, std::type_identity_t<Value> value) {
        auto &bucket = detail::insertion_bucket(map, key);
        if (bucket.key != EmptyKey) {
            return false;
        }
        bucket.key = key;
        bucket.value = value;
        ++map.entry_count;
        return true;
    }

    /*
     * Removes a key and returns whether it was present. Shifts later buckets
     * backward where their probe chain crosses the hole so lookup still reaches
     * them before encountering an empty bucket.
     */
    template <typename Key, typename Value, Key EmptyKey>
    bool erase(Map<Key, Value, EmptyKey> &map, std::type_identity_t<Key> key) noexcept {
        if (map.buckets.empty() || key == EmptyKey) {
            return false;
        }
        const std::size_t mask = map.buckets.size() - 1;
        std::size_t index = detail::hash(key) & mask;
        for (;;) {
            const auto &bucket = map.buckets[index];
            if (bucket.key == EmptyKey) {
                return false;
            }
            if (bucket.key == key) {
                break;
            }
            index = (index + 1) & mask;
        }
        --map.entry_count;
        std::size_t hole = index;
        std::size_t current = (hole + 1) & mask;
        while (map.buckets[current].key != EmptyKey) {
            const std::size_t ideal = detail::hash(map.buckets[current].key) & mask;
            if (((current - ideal) & mask) >= ((current - hole) & mask)) {
                map.buckets[hole] = map.buckets[current];
                hole = current;
            }
            current = (current + 1) & mask;
        }
        map.buckets[hole].key = EmptyKey;
        return true;
    }

} // namespace serakki::flat_map
