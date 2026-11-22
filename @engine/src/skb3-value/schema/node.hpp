#pragma once

#include "skb3-value/schema/tag.hpp"

#include <cstdint>

namespace serakki::skb3::value {

/*
 * Indexed entry in a parsed Document. Offset and length locate UTF-8
 * bytes for a string or the child entries for a container. The tag
 * tells a Value view which representation it can read.
 */
struct Node {
    Tag tag = Tag::null_v;
    std::uint32_t offset = 0;
    std::uint32_t length = 0;
    std::int64_t integer = 0;
};

}
