#include "game_runtime/error/engine_error.hpp"

#include <utility>

namespace serakki {
namespace {
ErrorCode domain_code(DomainTag tag) noexcept {
    switch (tag) {
    case DomainTag::runtime_invalid:
    case DomainTag::counter_missing:
    case DomainTag::input_run_plan_invalid:
        return ErrorCode::invalid_runtime;
    case DomainTag::cheat_mode_disabled:
        return ErrorCode::cheats_disabled;
    case DomainTag::board_item_reference_conflict:
    case DomainTag::revision_conflict:
        return ErrorCode::stale_reference;
    case DomainTag::identity_replay:
        return ErrorCode::unsupported_operation;
    case DomainTag::item_not_found:
    case DomainTag::item_held:
        return ErrorCode::owner_unavailable;
    case DomainTag::production_line_not_found:
        return ErrorCode::control_unavailable;
    default:
        return ErrorCode::admission_rejected;
    }
}
} // namespace

EngineError::EngineError(ErrorCode code, std::string message)
    : code_(code), message_(std::move(message)) {}

EngineError EngineError::domain(DomainTag tag, nlohmann::ordered_json data, std::string message) {
    EngineError error(domain_code(tag), std::move(message));
    error.tag_ = tag;
    error.data_ = std::move(data);
    return error;
}

EngineError EngineError::missing_item(IdentityText item_id, std::string message,
                                      std::optional<std::string_view> item_uid) {
    nlohmann::ordered_json data = {{"itemId", item_id.text()}};
    if (item_uid)
        data["itemUid"] = *item_uid;
    auto error = domain(DomainTag::item_not_found, std::move(data), std::move(message));
    error.item_id_ = std::move(item_id);
    return error;
}

nlohmann::ordered_json EngineError::wire() const {
    nlohmann::ordered_json result = {{"code", error_code_name(code_)}, {"message", message_}};
    if (tag_) {
        result["domainTag"] = domain_tag_name(*tag_);
        result["domainData"] = data_;
    }
    return result;
}

std::string_view error_code_name(ErrorCode code) noexcept {
    switch (code) {
    case ErrorCode::invalid_message:
        return "invalid-message";
    case ErrorCode::invalid_runtime:
        return "invalid-runtime";
    case ErrorCode::cheats_disabled:
        return "cheats-disabled";
    case ErrorCode::unsupported_operation:
        return "unsupported-operation";
    case ErrorCode::admission_rejected:
        return "admission-rejected";
    case ErrorCode::owner_unavailable:
        return "owner-unavailable";
    case ErrorCode::control_unavailable:
        return "control-unavailable";
    case ErrorCode::stale_reference:
        return "stale-reference";
    }
    std::unreachable();
}

std::string_view domain_tag_name(DomainTag tag) noexcept {
    switch (tag) {
    case DomainTag::runtime_invalid:
        return "RuntimeInvalidError";
    case DomainTag::runtime_not_empty:
        return "RuntimeNotEmptyError";
    case DomainTag::action_line_unavailable:
        return "ActionLineUnavailableError";
    case DomainTag::cheat_mode_disabled:
        return "CheatModeDisabledError";
    case DomainTag::exact_placement_unavailable:
    case DomainTag::placement_unavailable:
        return "PlacementUnavailableError";
    case DomainTag::board_item_reference_conflict:
        return "BoardItemReferenceConflictError";
    case DomainTag::revision_conflict:
        return "RevisionConflictError";
    case DomainTag::identity_replay:
        return "IdentityReplayError";
    case DomainTag::item_not_found:
        return "ItemNotFoundError";
    case DomainTag::production_line_not_found:
        return "ProductionLineNotFoundError";
    case DomainTag::counter_missing:
        return "CounterEvaluationError";
    case DomainTag::condition_evaluation:
        return "ConditionEvaluationError";
    case DomainTag::outcome_context_missing:
        return "OutcomeContextError";
    case DomainTag::order_reference:
        return "OrderReferenceError";
    case DomainTag::atmosphere_transition:
        return "AtmosphereTransitionError";
    case DomainTag::job_not_found:
        return "JobNotFoundError";
    case DomainTag::job_not_ready:
        return "JobNotReadyError";
    case DomainTag::line_run_unavailable:
        return "LineRunUnavailableError";
    case DomainTag::item_held:
        return "ItemHeldError";
    case DomainTag::order_unavailable:
        return "OrderUnavailableError";
    case DomainTag::move_blocked:
        return "MoveBlockedError";
    case DomainTag::space_not_found:
        return "SpaceNotFoundError";
    case DomainTag::interaction_unavailable:
        return "InteractionUnavailableError";
    case DomainTag::interaction_same_item:
        return "InteractionSameItemError";
    case DomainTag::interaction_rule_not_found:
        return "InteractionRuleNotFoundError";
    case DomainTag::input_run_plan_invalid:
        return "InputRunPlanInvalidError";
    case DomainTag::job_owner_busy:
        return "JobOwnerBusyError";
    case DomainTag::drop_destination_unavailable:
        return "DropDestinationUnavailableError";
    }
    std::unreachable();
}
} // namespace serakki
