#pragma once

#include <cstdint>

namespace serakki::skb3 {

    /*
     * Borrows one input frame. The start is fixed for offsets and tagged
     * values, while the cursor advances toward the exclusive end. Failure
     * stays latched even when the cursor reaches the end.
     */
    struct Reader {
        const std::uint8_t *start = nullptr;
        const std::uint8_t *cursor = nullptr;
        const std::uint8_t *end = nullptr;
        bool failed = false;
    };

} // namespace serakki::skb3
