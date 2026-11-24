#pragma once

namespace serakki::flat_map {

    /*
     * One bucket of the flat hash table. A live key claims the bucket and
     * makes its value available to callers.
     */
    template <typename Key, typename Value> struct Entry {
        /* The map's reserved key marks a free bucket and ends a lookup. */
        Key key;

        /* Payload for the key in this bucket. Its lifetime follows the table storage. */
        Value value;
    };

} // namespace serakki::flat_map
