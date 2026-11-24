#pragma once

#include <cstdint>

namespace serakki::skb3::query {

    /*
     * Identifies a read query and its matching reply layout.
     */
    enum class Operation : std::uint32_t {
        checkpoint_save = 64,
        publication_context = 65,
        publication_read = 66,
        board_read = 67,
        item_instances = 68,
        production_status = 69,
        board_layout = 70,
        state_inspect = 71,
        checkpoint_validate = 72,
    };

} // namespace serakki::skb3::query
