#pragma once

#include <cstdint>
#include <exception>
#include <nlohmann/json.hpp>
#include <optional>
#include <string>
#include <string_view>
#include <utility>

namespace serakki::next {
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
    destination
};

// Expected errors own only their cold wire payload. Dispatch uses closed tags.
class Failure final : public std::exception {
  public:
    Failure(FailureCode code, std::string message) : code_(code), message_(std::move(message)) {}
    Failure(FailureTag tag, nlohmann::ordered_json data, std::string message)
        : code_(domain_code(tag)), tag_(tag), data_(std::move(data)), message_(std::move(message)) {
    }
    [[nodiscard]] const char *what() const noexcept override { return message_.c_str(); }
    [[nodiscard]] FailureCode code() const noexcept { return code_; }
    [[nodiscard]] std::optional<FailureTag> tag() const noexcept { return tag_; }
    [[nodiscard]] const nlohmann::ordered_json &data() const noexcept { return data_; }
    [[nodiscard]] nlohmann::ordered_json wire() const {
        nlohmann::ordered_json result{{"code", code_name(code_)}, {"message", message_}};
        if (tag_) {
            result["domainTag"] = tag_name(*tag_);
            result["domainData"] = data_;
        }
        return result;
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
            return FailureCode::owner;
        case FailureTag::recipe:
            return FailureCode::control;
        default:
            return FailureCode::admission;
        }
    }
    static std::string_view code_name(FailureCode code) noexcept {
        switch (code) {
        case FailureCode::message:
            return "invalid-message";
        case FailureCode::runtime:
            return "invalid-runtime";
        case FailureCode::cheats:
            return "cheats-disabled";
        case FailureCode::operation:
            return "unsupported-operation";
        case FailureCode::admission:
            return "admission-rejected";
        case FailureCode::owner:
            return "owner-unavailable";
        case FailureCode::control:
            return "control-unavailable";
        case FailureCode::stale:
            return "stale-reference";
        }
        std::unreachable();
    }
    static std::string_view tag_name(FailureTag tag) noexcept {
        switch (tag) {
        case FailureTag::runtime:
            return "RuntimeInvalidError";
        case FailureTag::not_empty:
            return "RuntimeNotEmptyError";
        case FailureTag::action_line:
            return "ActionLineUnavailableError";
        case FailureTag::cheat_mode:
            return "CheatModeDisabledError";
        case FailureTag::placement:
            return "PlacementUnavailableError";
        case FailureTag::board_reference:
            return "BoardItemReferenceConflictError";
        case FailureTag::revision:
            return "RevisionConflictError";
        case FailureTag::item:
            return "ItemNotFoundError";
        case FailureTag::recipe:
            return "ProductionLineNotFoundError";
        case FailureTag::counter:
            return "CounterEvaluationError";
        case FailureTag::condition:
            return "ConditionEvaluationError";
        case FailureTag::context:
            return "OutcomeContextError";
        case FailureTag::order_reference:
            return "OrderReferenceError";
        case FailureTag::atmosphere:
            return "AtmosphereTransitionError";
        case FailureTag::job:
            return "JobNotFoundError";
        case FailureTag::job_ready:
            return "JobNotReadyError";
        case FailureTag::run_gate:
            return "LineRunUnavailableError";
        case FailureTag::held:
            return "ItemHeldError";
        case FailureTag::order:
            return "OrderUnavailableError";
        case FailureTag::move:
            return "MoveBlockedError";
        case FailureTag::space:
            return "SpaceNotFoundError";
        case FailureTag::interaction:
            return "InteractionUnavailableError";
        case FailureTag::same_item:
            return "InteractionSameItemError";
        case FailureTag::interaction_rule:
            return "InteractionRuleNotFoundError";
        case FailureTag::material_plan:
            return "InputRunPlanInvalidError";
        case FailureTag::busy:
            return "JobOwnerBusyError";
        case FailureTag::destination:
            return "DropDestinationUnavailableError";
        }
        std::unreachable();
    }
    FailureCode code_;
    std::optional<FailureTag> tag_;
    nlohmann::ordered_json data_;
    std::string message_;
};
} // namespace serakki::next
