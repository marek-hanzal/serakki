#pragma once

#include "skb3-command/schema/malformed.hpp"
#include "skb3-reader/fn/cursor.hpp"

namespace serakki::skb3 {
    struct Reader;
}

namespace serakki::skb3::command {

    /*
     * Requires all command fields to be readable and the frame to be consumed
     * before dispatch can apply an operation.
     */
    inline void require_complete(const Reader &input) {
        if (!reader::complete(input)) {
            throw Malformed{};
        }
    }

} // namespace serakki::skb3::command
