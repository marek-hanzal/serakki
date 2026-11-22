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
    studio_instances = 68,
    studio_production_status = 69,
    studio_board_text = 70,
    studio_inspect_state = 71,
    checkpoint_validate = 72,
};

}
