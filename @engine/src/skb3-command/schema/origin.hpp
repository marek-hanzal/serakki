#pragma once

#include <cstdint>

namespace serakki::skb3::command {

    /*
     * Distinguishes tool calls, bare Board calls and stamped UI calls.
     * Command admission uses this kind with the requested operation.
     */
    enum class Origin : std::uint8_t {
        tool = 0,
        board_bare = 1,
        board_ui = 2,
        detail_ui = 3,
    };

} // namespace serakki::skb3::command
