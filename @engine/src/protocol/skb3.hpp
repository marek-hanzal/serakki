#pragma once

#include <cmath>
#include <cstdint>
#include <optional>
#include <cstdlib>

namespace neon::skb3 {

inline constexpr std::uint32_t kMagic = 0x33424b53U; // "SKB3" little-endian
inline constexpr double kHundredthsLimit = 0x1p50;

[[nodiscard]] inline std::optional<std::int64_t> hundredths(double value) noexcept {
    const double units = std::round(value * 100.0);
    if (!(std::abs(units) <= kHundredthsLimit) || units / 100.0 != value) return std::nullopt;
    return static_cast<std::int64_t>(units);
}

enum class MessageKind : std::uint8_t {
    construct = 0,
    command = 1,
    query = 2,
    control = 3,
    snapshot = 4,
    inspection = 5,
    failure = 6,
    value = 7,
};

enum class ValueTag : std::uint8_t {
    null_v = 0,
    false_v = 1,
    true_v = 2,
    number_v = 3,
    string_v = 4,
    array_v = 5,
    object_v = 6,
};

enum class CommandOp : std::uint32_t {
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
    ui_interaction_execute = 25,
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
