#pragma once

#include <cstdint>

// The u32 failure identities the engine reports, mirrored by the host's
// `EngineErrorCode`; the high word names the failure family.
namespace serakki::inline next::failure_code {
    inline constexpr std::uint32_t invalid_message = 0x00010001, invalid_native_arguments = 0x00010002,
                                   invalid_native_receiver = 0x00010003;
    inline constexpr std::uint32_t invalid_runtime = 0x00020001, runtime_invalid = 0x00020002,
                                   counter_evaluation = 0x00020003;
    inline constexpr std::uint32_t cheats_disabled = 0x00030001, cheat_mode_disabled = 0x00030002;
    inline constexpr std::uint32_t unsupported_operation = 0x00040001;
    inline constexpr std::uint32_t runtime_not_empty = 0x00050002, placement_unavailable = 0x00050004,
                                   condition_evaluation = 0x00050005, outcome_context = 0x00050006,
                                   order_reference = 0x00050007, atmosphere_transition = 0x00050008,
                                   line_run_unavailable = 0x0005000b, order_unavailable = 0x0005000c,
                                   move_blocked = 0x0005000d,
                                   space_not_found = 0x0005000e, interaction_unavailable = 0x0005000f,
                                   job_owner_busy = 0x00050012, destination_unavailable = 0x00050013;
    inline constexpr std::uint32_t item_not_found = 0x00060002, item_held = 0x00060003, interaction_busy = 0x00060004,
                                   interaction_retired = 0x00060005;
    inline constexpr std::uint32_t control_unavailable = 0x00070001, production_line_not_found = 0x00070002;
    inline constexpr std::uint32_t board_item_reference_conflict = 0x00080002, revision_conflict = 0x00080003;
    inline constexpr std::uint32_t native_engine_failure = 0x00090001;
} // namespace serakki::inline next::failure_code
