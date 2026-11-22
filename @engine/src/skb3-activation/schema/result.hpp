#pragma once

#include <cstdint>

namespace serakki::skb3::activation {

/*
 * Tells the host how to settle an Item activation.
 */
enum class Result : std::uint8_t {
    open_detail = 1,
    accepted = 2,
    stale = 3,
};

}
