#pragma once

#include "skb3-value/schema/tag.hpp"

#include <cstdint>

namespace serakki::skb3::tree {

    /*
     * One tagged value in the Tree. The tag tells a Value view which
     * representation it can read.
     */
    struct Node {
        serakki::skb3::value::Tag tag = serakki::skb3::value::Tag::null_v;

        /* Start of a string in the input or of a container's run in a child table. */
        std::uint32_t offset = 0;

        /* Number of bytes in the string or entries in the container. */
        std::uint32_t length = 0;

        /* Signed value for the integer tag. */
        std::int64_t integer = 0;
    };

} // namespace serakki::skb3::tree
