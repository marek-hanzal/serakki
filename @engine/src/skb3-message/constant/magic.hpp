#pragma once

#include <cstdint>

namespace serakki::skb3::message {

    /* Four frame bytes interpreted as an unsigned little-endian word. */
    inline constexpr std::uint32_t kMagic = 0x33424b53U;

} // namespace serakki::skb3::message
