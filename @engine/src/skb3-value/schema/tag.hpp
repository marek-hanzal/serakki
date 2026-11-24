#pragma once

#include <cstdint>

namespace serakki::skb3::value {

    /*
     * Identifies a tagged value in Construct's authored Config.
     */
    enum class Tag : std::uint8_t {
        null_v = 0,
        false_v = 1,
        true_v = 2,
        string_v = 4,
        array_v = 5,
        object_v = 6,
        integer_v = 7,
    };

} // namespace serakki::skb3::value
