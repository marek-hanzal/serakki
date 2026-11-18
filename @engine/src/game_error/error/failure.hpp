#pragma once

#include "condition/schema/condition_result.hpp"
#include "world_admission/schema/world_issue.hpp"

#include <cstdint>
#include <exception>
#include <initializer_list>
#include <optional>
#include <stdexcept>
#include <string>
#include <utility>
#include <variant>

namespace serakki {
    enum class FailureCode : std::uint8_t {
        message,
        runtime,
        cheats,
        operation,
        admission,
        owner,
        control,
        stale
    };
    enum class FailureTag : std::uint8_t {
        runtime,
        not_empty,
        action_line,
        cheat_mode,
        placement,
        board_reference,
        revision,
        item,
        recipe,
        counter,
        condition,
        context,
        order_reference,
        atmosphere,
        job,
        job_ready,
        run_gate,
        held,
        order,
        move,
        space,
        interaction,
        same_item,
        interaction_rule,
        material_plan,
        busy,
        destination,
        interaction_busy,
        interaction_retired
    };

    // Stable wire IDs: upper 16 bits identify the family; lower 16 identify its error.
    // Internal FailureCode/FailureTag ordinals never become transport values.
    enum class FailureWireCode : std::uint32_t {
        invalid_message = 0x00010001,
        invalid_native_arguments = 0x00010002,
        invalid_native_receiver = 0x00010003,
        invalid_runtime = 0x00020001,
        runtime_invalid = 0x00020002,
        counter_evaluation = 0x00020003,
        input_run_plan_invalid = 0x00020004,
        cheats_disabled = 0x00030001,
        cheat_mode_disabled = 0x00030002,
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

    // Stable SKB2 IDs for deciding references.
    enum class FailureField : std::uint8_t {
        item_id = 1,
        item_uid = 2,
        item_count = 3,
        entity_id = 4,
        owner_item_id = 5,
        production_uid = 6,
        input_index = 7,
        space = 8,
        space_uid = 9,
        atmosphere_uid = 10,
        phase_uid = 11,
        counter_uid = 12,
        group_uid = 13,
        definitions_uid = 14,
        condition_uid = 15,
        ruleset_uid = 16,
        rule_index = 17,
        reason = 18,
        job_ids = 19,
    };

    struct SingleJobReference {
        Identity id;
    };

    struct FailureReference {
        FailureField field;
        std::variant<std::uint64_t, std::string, SingleJobReference> value;

        FailureReference(FailureField key, std::uint64_t number) : field(key), value(number) {
        }

        FailureReference(FailureField key, const char *text)
            : field(key), value(std::string(text)) {
        }

        FailureReference(FailureField key, SingleJobReference job) : field(key), value(job) {
        }
    };

    class BinaryReplyWriter;

    // Expected rejections retain the deciding references until the host asks for bytes.
    class Failure final : public std::exception {
      public:
        struct Interaction {
            DefinitionId rule;
            bool receiver;
            Identity changed_item;
            ConditionResult condition;
        };

        Failure(FailureCode code, std::string message) : code_(code), message_(std::move(message)) {
        }

        Failure(
            FailureCode code,
            std::initializer_list<FailureReference> references,
            std::string message
        )
            : code_(code), data_(std::vector(references)), message_(std::move(message)) {
        }

        Failure(FailureTag tag, std::string message)
            : code_(domain_code(tag)), tag_(tag), message_(std::move(message)) {
        }

        Failure(
            FailureTag tag,
            std::initializer_list<FailureReference> references,
            std::string message
        )
            : Failure(tag, std::vector(references), std::move(message)) {
        }

        Failure(FailureTag tag, std::vector<FailureReference> references, std::string message)
            : code_(domain_code(tag)), tag_(tag), data_(std::move(references)),
              message_(std::move(message)) {
        }

        explicit Failure(Interaction detail, std::string message)
            : code_(domain_code(FailureTag::interaction)), tag_(FailureTag::interaction),
              data_(detail), message_(std::move(message)) {
        }

        explicit Failure(std::vector<WorldIssue> issues)
            : code_(domain_code(FailureTag::runtime)), tag_(FailureTag::runtime),
              data_(std::move(issues)), message_("The Game runtime is invalid.") {
        }

        [[nodiscard]] const char *what() const noexcept override {
            return message_.c_str();
        }

        [[nodiscard]] FailureCode code() const noexcept {
            return code_;
        }

        [[nodiscard]] std::optional<FailureTag> tag() const noexcept {
            return tag_;
        }

        [[nodiscard]] std::optional<Identity> item_id() const noexcept;

        [[nodiscard]] std::uint32_t wire_code() const noexcept {
            return static_cast<std::uint32_t>(
                tag_ ? typed_wire_code(*tag_) : generic_wire_code(code_)
            );
        }

      private:
        static FailureCode domain_code(FailureTag tag) noexcept {
            switch (tag) {
            case FailureTag::runtime:
            case FailureTag::counter:
            case FailureTag::material_plan:
                return FailureCode::runtime;
            case FailureTag::cheat_mode:
                return FailureCode::cheats;
            case FailureTag::board_reference:
            case FailureTag::revision:
                return FailureCode::stale;
            case FailureTag::item:
            case FailureTag::held:
            case FailureTag::interaction_busy:
            case FailureTag::interaction_retired:
                return FailureCode::owner;
            case FailureTag::recipe:
                return FailureCode::control;
            default:
                return FailureCode::admission;
            }
        }

        static FailureWireCode generic_wire_code(FailureCode value) noexcept {
            switch (value) {
            case FailureCode::message:
                return FailureWireCode::invalid_message;
            case FailureCode::runtime:
                return FailureWireCode::invalid_runtime;
            case FailureCode::cheats:
                return FailureWireCode::cheats_disabled;
            case FailureCode::operation:
                return FailureWireCode::unsupported_operation;
            case FailureCode::admission:
                return FailureWireCode::admission_rejected;
            case FailureCode::owner:
                return FailureWireCode::owner_unavailable;
            case FailureCode::control:
                return FailureWireCode::control_unavailable;
            case FailureCode::stale:
                return FailureWireCode::stale_reference;
            }
            std::unreachable();
        }

        static FailureWireCode typed_wire_code(FailureTag value) noexcept {
            switch (value) {
            case FailureTag::runtime:
                return FailureWireCode::runtime_invalid;
            case FailureTag::not_empty:
                return FailureWireCode::runtime_not_empty;
            case FailureTag::action_line:
                return FailureWireCode::action_line_unavailable;
            case FailureTag::cheat_mode:
                return FailureWireCode::cheat_mode_disabled;
            case FailureTag::placement:
                return FailureWireCode::placement_unavailable;
            case FailureTag::board_reference:
                return FailureWireCode::board_item_reference_conflict;
            case FailureTag::revision:
                return FailureWireCode::revision_conflict;
            case FailureTag::item:
                return FailureWireCode::item_not_found;
            case FailureTag::recipe:
                return FailureWireCode::production_line_not_found;
            case FailureTag::counter:
                return FailureWireCode::counter_evaluation;
            case FailureTag::condition:
                return FailureWireCode::condition_evaluation;
            case FailureTag::context:
                return FailureWireCode::outcome_context;
            case FailureTag::order_reference:
                return FailureWireCode::order_reference;
            case FailureTag::atmosphere:
                return FailureWireCode::atmosphere_transition;
            case FailureTag::job:
                return FailureWireCode::job_not_found;
            case FailureTag::job_ready:
                return FailureWireCode::job_not_ready;
            case FailureTag::run_gate:
                return FailureWireCode::line_run_unavailable;
            case FailureTag::held:
                return FailureWireCode::item_held;
            case FailureTag::order:
                return FailureWireCode::order_unavailable;
            case FailureTag::move:
                return FailureWireCode::move_blocked;
            case FailureTag::space:
                return FailureWireCode::space_not_found;
            case FailureTag::interaction:
                return FailureWireCode::interaction_unavailable;
            case FailureTag::same_item:
                return FailureWireCode::interaction_same_item;
            case FailureTag::interaction_rule:
                return FailureWireCode::interaction_rule_not_found;
            case FailureTag::material_plan:
                return FailureWireCode::input_run_plan_invalid;
            case FailureTag::busy:
                return FailureWireCode::job_owner_busy;
            case FailureTag::destination:
                return FailureWireCode::drop_destination_unavailable;
            case FailureTag::interaction_busy:
                return FailureWireCode::interaction_busy;
            case FailureTag::interaction_retired:
                return FailureWireCode::interaction_retired;
            }
            std::unreachable();
        }

        FailureCode code_;
        std::optional<FailureTag> tag_;
        std::variant<
            std::monostate,
            std::vector<FailureReference>,
            Interaction,
            std::vector<WorldIssue>>
            data_;
        std::string message_;
        friend class BinaryReplyWriter;
    };
} // namespace serakki
