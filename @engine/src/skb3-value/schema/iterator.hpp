#pragma once

#include <cstdint>

namespace serakki::skb3::tree {
    struct Tree;
}

namespace serakki::skb3::value {

    /*
     * Walks the immediate entries of one array in wire order.
     * Keeping the table and its first slot here avoids visiting the parent
     * node again on each entry.
     */
    struct Iterator {
        /* Supplies the child table and the values it indexes. */
        const tree::Tree *tree = nullptr;

        /* Offset of the array's first entry in the child table. */
        std::uint32_t first_slot = 0;

        /* Distance from the first entry, or the collection length at end. */
        std::uint32_t position = 0;
    };

} // namespace serakki::skb3::value
