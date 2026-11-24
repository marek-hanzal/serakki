#pragma once

#include <cstdint>

namespace serakki::skb3::message {

    /*
     * Discriminates the frame before its payload is decoded.
     */
    enum class Kind : std::uint8_t {
        construct = 0,
        command = 1,
        query = 2,
        control = 3,
        inspection = 5,
        failure = 6,
        value = 7,
    };

} // namespace serakki::skb3::message
