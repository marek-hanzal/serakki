#pragma once

#include <cstdint>

namespace serakki::skb3::value {

/*
 * One object member. The key borrows the input bytes, and the value
 * index refers to a Node in the same Document.
 */
struct Member {
    std::uint32_t key_offset = 0;
    std::uint32_t key_length = 0;
    std::uint32_t value_index = 0;
};

}
