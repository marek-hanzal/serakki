#pragma once

#include <cstdint>

namespace serakki::skb3::drop {

/*
 * Discriminates a drop settlement and the corresponding preview.
 */
enum class Kind : std::uint8_t {
    move = 1,
    swap = 2,
    interaction = 3,
    ignored = 4,
    reject = 5,
};

}
