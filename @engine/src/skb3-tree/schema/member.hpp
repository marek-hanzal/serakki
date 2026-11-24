#pragma once

#include <cstdint>

namespace serakki::skb3::tree {

    /*
     * One object member. The key borrows the input bytes, and the value
     * index refers to a Node in the same Tree.
     */
    struct Member {
        /* Offset of the key into the borrowed input buffer. */
        std::uint32_t key_offset = 0;

        /* Number of UTF-8 bytes in the key. */
        std::uint32_t key_length = 0;

        /* Node index of this member's value. */
        std::uint32_t value_index = 0;
    };

} // namespace serakki::skb3::tree
