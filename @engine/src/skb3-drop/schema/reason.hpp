#pragma once

#include <cstdint>

namespace serakki::skb3::drop {

/*
 * Explains a rejected drop without a gameplay mutation.
 */
enum class Reason : std::uint8_t {
    occupied = 1,
    blocked = 2,
    stale_source = 3,
    stale_target = 4,
    invalid_target = 5,
};

}
