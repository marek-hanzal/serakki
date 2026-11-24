#pragma once

#include <cstdint>

namespace serakki::skb3::tree {
    struct Tree;
}

namespace serakki::skb3::value {

    /*
     * Walks the immediate entries of one array or object in authored order.
     * Keeping the table and its first slot here avoids visiting the parent
     * node again on each entry.
     */
    struct Iterator {
        /* Supplies the child tables and the bytes that hold object keys. */
        const tree::Tree *tree = nullptr;

        /* Offset of the collection's first entry in the selected table. */
        std::uint32_t first_slot = 0;

        /* Distance from the first entry, or the collection length at end. */
        std::uint32_t position = 0;

        /* Chooses the object member table instead of the array child table. */
        bool is_object = false;
    };

} // namespace serakki::skb3::value
