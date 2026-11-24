#pragma once

#include <cstdint>

namespace serakki::skb3::command {

    /*
     * Identifies the command request and its matching positional reply.
     */
    enum class Operation : std::uint32_t {
        session_preferences = 1,
        world_set_time = 2,
        game_start = 3,
        item_spawn = 4,
        interaction_hold = 5,
        interaction_release = 6,
        item_remove = 7,
        space_select = 8,
        item_relocate = 9,
        space_reset = 10,
        production_start = 11,
        item_activate = 12,
        production_cancel_job = 13,
        simulation_advance = 14,
        interaction_drop = 15,
        internal_apply_receive = 16,
        ui_item_activate = 17,
        ui_production_start = 18,
        ui_production_cancel_job = 19,
        ui_interaction_start = 20,
        ui_interaction_cancel = 21,
        ui_interaction_execute = 22,
    };

} // namespace serakki::skb3::command
