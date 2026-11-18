#pragma once

#include <cstdint>

namespace serakki::skb2 {
    inline constexpr std::uint32_t magic = UINT32_C(0x32424b53);

    enum class MessageKind : std::uint8_t { value = 0, command_reply = 1 };

    // The generic SKB2 number in a request's op field selects one operation on its channel.
    enum class Command : std::uint8_t {
        session_preferences = 1,
        game_acknowledge_entry = 2,
        cheat_set_speed_up = 3,
        cheat_set_world_time = 4,
        game_start = 5,
        cheat_spawn_item = 6,
        interaction_hold = 7,
        interaction_release = 8,
        cheat_remove_item = 9,
        studio_show_space = 10,
        studio_relocate_item = 11,
        studio_reset_space = 12,
        production_start = 13,
        item_activate = 14,
        production_cancel_job = 15,
        simulation_advance = 16,
        interaction_drop = 17,
        internal_apply_receive = 18,
        ui_item_activate = 19,
        ui_production_start = 20,
        ui_production_cancel_job = 21,
        ui_cheat_remove_item = 22,
        ui_interaction_start = 23,
        ui_interaction_cancel = 24,
        ui_interaction_execute = 25
    };

    enum class Query : std::uint8_t {
        checkpoint_save = 64,
        publication_context = 65,
        publication_read = 66,
        board_read = 67,
        studio_instances = 68,
        studio_production_status = 69,
        studio_board_text = 70,
        studio_inspect_state = 71,
        checkpoint_validate = 72
    };

    enum class Control : std::uint8_t {
        view_set = 128,
        interaction_target = 129,
        publication_consume = 130,
        publication_reset = 131
    };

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
