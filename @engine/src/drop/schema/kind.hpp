#pragma once

#include <cstdint>

namespace serakki::drop {

    /*
     * Decision made by Drop classification. Values also identify the preview
     * and result alternatives in SKB3.
     */
    enum class Kind : std::uint8_t {
        move = 1,
        swap = 2,
        interaction = 3,
        ignored = 4,
        reject = 5,
    };

} // namespace serakki::drop
