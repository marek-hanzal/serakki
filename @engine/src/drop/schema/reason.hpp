#pragma once

#include <cstdint>

namespace serakki::drop {

    /*
     * Reason a Drop cannot settle. Values are also used in SKB3 rejections.
     */
    enum class Reason : std::uint8_t {
        occupied = 1,
        blocked = 2,
        stale_source = 3,
        stale_target = 4,
        invalid_target = 5,
    };

} // namespace serakki::drop
