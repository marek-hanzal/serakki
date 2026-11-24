#pragma once

#include <cstdint>

namespace serakki::skb3::value {

    /*
     * Identifies a scalar or positional array in Construct's Config.
     */
    enum class Tag : std::uint8_t {
        null_v = 0,
        false_v = 1,
        true_v = 2,
        absent_v = 3,
        string_v = 4,
        array_v = 5,
        integer_v = 7,
    };

} // namespace serakki::skb3::value
