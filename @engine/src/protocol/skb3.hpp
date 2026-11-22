#pragma once

#include <cstdint>

namespace neon::skb3 {

inline constexpr std::uint32_t kMagic = 0x33424b53U; // "SKB3" little-endian

enum class MessageKind : std::uint8_t {
    construct = 0,
    command = 1,
    query = 2,
    control = 3,
    inspection = 5,
    failure = 6,
    value = 7,
};

enum class ValueTag : std::uint8_t {
    null_v = 0,
    false_v = 1,
    true_v = 2,
    string_v = 4,
    array_v = 5,
    object_v = 6,
    integer_v = 7,
};

enum class CommandOp : std::uint32_t {
    session_preferences = 1,
    world_set_time = 2,
    game_start = 3,
    item_spawn = 4,
    interaction_hold = 5,
    interaction_release = 6,
    item_remove = 7,
    studio_show_space = 8,
    studio_relocate_item = 9,
    studio_reset_space = 10,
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

enum class QueryOp : std::uint32_t {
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

enum class ControlOp : std::uint32_t {
    view_set = 128,
    interaction_target = 129,
    publication_consume = 130,
    publication_reset = 131,
};

enum class DropKind : std::uint8_t {
    move = 1,
    swap = 2,
    interaction = 3,
    ignored = 4,
    reject = 5,
};

enum class DropRejectedReason : std::uint8_t {
    occupied = 1,
    blocked = 2,
    stale_source = 3,
    stale_target = 4,
    invalid_target = 5,
};

enum class ActivationResult : std::uint8_t {
    open_detail = 1,
    accepted = 2,
    stale = 3,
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
    current_space_changed = 13,
    space_init = 14,
};

} // namespace neon::skb3
