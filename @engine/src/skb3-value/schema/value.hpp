#pragma once

#include <cstdint>
#include <string_view>

namespace serakki::skb3::tree {
    struct Tree;
}

namespace serakki::skb3::value {

    /*
     * Borrows one node and its key during compilation of Construct.config.
     * The Tree and its input bytes own the storage for every view.
     */
    struct Value {
        /* Supplies indexed nodes. A null pointer represents an invalid view. */
        const tree::Tree *tree = nullptr;

        /* Addresses the node that describes the value's tag and payload. */
        std::uint32_t node_index = 0;

        /* Borrows the authored key for an object member. Other views have no key. */
        std::string_view key{};
    };

} // namespace serakki::skb3::value
