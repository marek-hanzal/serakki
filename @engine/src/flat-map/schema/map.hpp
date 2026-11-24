#pragma once

#include "flat-map/schema/entry.hpp" // IWYU pragma: export

#include <cstddef>
#include <type_traits>
#include <vector>

namespace serakki::flat_map {

    /*
     * Stores key/value pairs in one contiguous hash table. Compiled catalogs and
     * live identity indexes use it to map numeric IDs to dense definition or
     * runtime slots without a separate allocation for each pair. EmptyKey is
     * reserved, so callers insert only keys distinct from it.
     */
    template <typename Key, typename Value, Key EmptyKey = Key{0}> struct Map {
        static_assert(std::is_trivially_copyable_v<Key> && std::is_trivially_copyable_v<Value>);

        /* A power-of-two table once allocated. Colliding keys probe consecutive buckets. */
        std::vector<Entry<Key, Value>> buckets;

        /* Number of live pairs, used to decide when the probe table must grow. */
        std::size_t entry_count = 0;
    };

} // namespace serakki::flat_map
