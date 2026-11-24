#pragma once

#include "skb3-tree/schema/member.hpp"
#include "skb3-tree/schema/node.hpp"

#include <cstdint>
#include <vector>

namespace serakki::skb3::tree {

    /*
     * Indexed storage for one parsed SKB3 value. Value views use node indexes
     * to traverse the tree while the enclosing Config is compiled.
     */
    struct Tree {
        /* Start of the borrowed input buffer. Strings and keys store offsets from here. */
        const char *input_begin = nullptr;

        /* Parsed values in traversal order. Node zero is the root after a successful read. */
        std::vector<Node> nodes;

        /* Each array Node addresses a contiguous run of child node indexes here. */
        std::vector<std::uint32_t> array_children;

        /* Each object Node addresses a contiguous run of key and value pairs here. */
        std::vector<Member> object_members;
    };

} // namespace serakki::skb3::tree
