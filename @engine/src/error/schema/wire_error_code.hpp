#pragma once

#include <cstdint>

namespace serakki::error {

    /* Stable SKB3 failure codes shared by the engine, hosts and Game decoder. */
    enum class WireErrorCode : std::uint32_t {
        invalid_message = 0x00010001,
        invalid_native_arguments = 0x00010002,
        invalid_native_receiver = 0x00010003,

        invalid_runtime = 0x00020001,
        runtime_invalid = 0x00020002,
        counter_evaluation = 0x00020003,
        input_run_plan_invalid = 0x00020004,

        unsupported_operation = 0x00040001,

        admission_rejected = 0x00050001,
        runtime_not_empty = 0x00050002,
        action_line_unavailable = 0x00050003,
        placement_unavailable = 0x00050004,
        condition_evaluation = 0x00050005,
        outcome_context = 0x00050006,
        order_reference = 0x00050007,
        atmosphere_transition = 0x00050008,
        job_not_found = 0x00050009,
        job_not_ready = 0x0005000a,
        line_run_unavailable = 0x0005000b,
        order_unavailable = 0x0005000c,
        move_blocked = 0x0005000d,
        space_not_found = 0x0005000e,
        interaction_unavailable = 0x0005000f,
        interaction_same_item = 0x00050010,
        interaction_rule_not_found = 0x00050011,
        job_owner_busy = 0x00050012,
        drop_destination_unavailable = 0x00050013,
        item_outside_active_space = 0x00050014,

        owner_unavailable = 0x00060001,
        item_not_found = 0x00060002,
        item_held = 0x00060003,
        interaction_busy = 0x00060004,
        interaction_retired = 0x00060005,

        control_unavailable = 0x00070001,
        production_line_not_found = 0x00070002,

        stale_reference = 0x00080001,
        board_item_reference_conflict = 0x00080002,
        revision_conflict = 0x00080003,

        native_engine_failure = 0x00090001,
        native_resource_failure = 0x00090002,
    };

} // namespace serakki::error
