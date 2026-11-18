#pragma once

#include <cstdint>

namespace serakki::skb2 {
    inline constexpr std::uint32_t magic = UINT32_C(0x32424b53);

    enum class MessageKind : std::uint8_t { value = 0, command_reply = 1 };

    enum class ValueTag : std::uint8_t {
        null = 0,
        false_value = 1,
        true_value = 2,
        number = 3,
        string = 4,
        array = 5,
        object = 6
    };

    enum class EventTag : std::uint8_t {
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
        current_space_changed = 13
    };
} // namespace serakki::skb2
