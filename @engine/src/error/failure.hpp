#pragma once

#include "identity/schema/identity.hpp"
#include "error/world_issue.hpp"
#include "kernel/types.hpp"
#include "uid/schema/uid.hpp"

#include <cstdint>
#include <exception>
#include <initializer_list> // IWYU pragma: keep
#include <optional>
#include <string>
#include <utility>
#include <variant>
#include <vector>

namespace neon {

struct RuleWitness {
    serakki::uid::Uid group_uid = 0;
    std::uint32_t rule_index = kNoDef;
};

struct ConditionResult {
    bool active = true;
    serakki::uid::Uid condition_uid = 0;
    RuleWitness witness{};
    bool has_hint = false;
};

// Stable uint32 C++ wire codes matching EngineErrorCode.ts.
enum class WireErrorCode : std::uint32_t {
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

// Stable SKB3 FailureField IDs matching docs/skb3.md and Skb3.ts.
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

struct SingleJobRef {
    serakki::identity::Identity id = 0;
};

struct FailureRef {
    FailureField field;
    std::variant<std::uint64_t, std::string, SingleJobRef> value;

    FailureRef(FailureField f, std::uint64_t v) : field(f), value(v) {}
    FailureRef(FailureField f, const char *v) : field(f), value(std::string(v)) {}
    FailureRef(FailureField f, std::string v) : field(f), value(std::move(v)) {}
    FailureRef(FailureField f, SingleJobRef v) : field(f), value(v) {}
};

struct InteractionFailureDetail {
    serakki::uid::Uid rule_uid = 0;
    bool receiver = false;
    serakki::identity::Identity changed_item = 0;
    ConditionResult condition{};
};

class Failure final : public std::exception {
  public:
    using Payload = std::variant<
        std::monostate,
        std::vector<FailureRef>,
        InteractionFailureDetail,
        std::vector<WorldIssue>>;

    Failure(WireErrorCode code, std::string msg) : code_(code), message_(std::move(msg)) {}

    Failure(WireErrorCode code, std::initializer_list<FailureRef> refs, std::string msg)
        : code_(code), payload_(std::vector<FailureRef>(refs)), message_(std::move(msg)) {}

    Failure(WireErrorCode code, std::vector<FailureRef> refs, std::string msg)
        : code_(code), payload_(std::move(refs)), message_(std::move(msg)) {}

    explicit Failure(InteractionFailureDetail detail, std::string msg)
        : code_(WireErrorCode::interaction_unavailable), payload_(detail),
          message_(std::move(msg)) {}

    explicit Failure(std::vector<WorldIssue> issues)
        : code_(WireErrorCode::runtime_invalid), payload_(std::move(issues)),
          message_("The Game runtime is invalid.") {}

    [[nodiscard]] const char *what() const noexcept override { return message_.c_str(); }
    [[nodiscard]] WireErrorCode wire_code() const noexcept { return code_; }
    [[nodiscard]] const Payload &payload() const noexcept { return payload_; }

    [[nodiscard]] std::optional<serakki::identity::Identity> item_id() const noexcept {
        if (const auto *refs = std::get_if<std::vector<FailureRef>>(&payload_)) {
            for (const auto &r : *refs) {
                if (r.field == FailureField::item_id) {
                    if (const auto *n = std::get_if<std::uint64_t>(&r.value)) return *n;
                }
            }
        }
        return {};
    }

  private:
    WireErrorCode code_;
    Payload payload_;
    std::string message_;
};

} // namespace neon
