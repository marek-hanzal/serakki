#pragma once

#include <cstdint>

namespace serakki::skb3::event {

    /*
     * Identifies a published command fact in one byte. The Worker reads this
     * tag before the payload to choose its positional layout. The explicit
     * numbers belong to the SKB3 wire contract in docs/skb3.md.
     */
    enum class Tag : std::uint8_t {
        job_started = 0,
        job_completed = 1,
        job_aborted = 2,
        space_reset = 3,
        item_moved = 4,
        item_placed = 5,
        item_swapped = 6,
        item_interacted = 7,
        item_disappeared = 8,
        counter_changed = 9,
        item_removed = 10,
        item_spawned = 11,
        item_consumed = 12,
        current_space_changed = 13,
        space_init = 14,
    };

} // namespace serakki::skb3::event
