#include "condition/service/evaluate_runtime_condition.hpp"

#include "game_config/schema/game_config.hpp"
#include "outcome/type/outcome_result.hpp"

namespace serakki {
EngineError condition_error(const ConditionError &error, const GameConfig &config,
                            const std::shared_ptr<RuntimeMemory> &memory) {
    const auto text = [&](Symbol symbol) { return config.symbols().text(symbol); };
    if (error.reason == ConditionFailure::invalid_data) {
        return EngineError(ErrorCode::invalid_runtime, error.diagnostic.present()
                                                           ? std::string(text(error.diagnostic))
                                                           : "Condition context is invalid.");
    }
    if (error.reason == ConditionFailure::item_not_found) {
        return EngineError::domain(DomainTag::item_not_found, {{"itemUid", text(error.item_uid)}},
                                   "Condition Item definition is missing.");
    }
    if (error.reason == ConditionFailure::space_not_found) {
        return outcome_error(OutcomeFailure{SpaceNotFoundFailure{error.space, error.space_uid},
                                            "Condition origin Space is missing."},
                             config, memory);
    }
    nlohmann::ordered_json data = {{"definitionsUid", text(error.definitions_uid)},
                                   {"conditionUid", text(error.condition_uid)}};
    if (error.provenance.rule_set_uid.present()) {
        data["ruleSetUid"] = text(error.provenance.rule_set_uid);
    }
    if (error.provenance.rule_index)
        data["ruleIndex"] = *error.provenance.rule_index;
    switch (error.reason) {
    case ConditionFailure::invalid_subject:
        data["reason"] = "invalid-subject";
        break;
    case ConditionFailure::missing_subject:
        data["reason"] = "missing-subject";
        break;
    case ConditionFailure::missing_origin:
        data["reason"] = "missing-origin";
        break;
    case ConditionFailure::missing_condition:
        data["reason"] = "missing-condition";
        break;
    case ConditionFailure::empty_condition:
        data["reason"] = "empty-condition";
        break;
    case ConditionFailure::empty_ruleset:
        data["reason"] = "empty-ruleset";
        break;
    case ConditionFailure::invalid_origin:
        data["reason"] = "invalid-origin";
        break;
    case ConditionFailure::missing_counter:
        data["reason"] = "missing-counter";
        data["counterUid"] = text(error.counter_uid);
        break;
    case ConditionFailure::missing_group:
        data["reason"] = "missing-group";
        data["groupUid"] = text(error.group_uid);
        break;
    case ConditionFailure::missing_space:
        data["reason"] = "missing-space";
        break;
    case ConditionFailure::missing_atmosphere:
        data["reason"] = "missing-atmosphere";
        break;
    case ConditionFailure::missing_atmosphere_phase:
        data["reason"] = "missing-atmosphere-phase";
        break;
    default:
        std::unreachable();
    }
    if (error.space_uid.present())
        data["spaceUid"] = text(error.space_uid);
    if (error.counter_uid.present())
        data["counterUid"] = text(error.counter_uid);
    if (error.atmosphere_uid.present())
        data["atmosphereUid"] = text(error.atmosphere_uid);
    if (error.phase_uid.present())
        data["phaseUid"] = text(error.phase_uid);
    return EngineError::domain(DomainTag::condition_evaluation, std::move(data),
                               "Condition evaluation failed.");
}

ConditionResult evaluate_runtime_condition(ConditionEvaluator &evaluator, Symbol uid,
                                           const ConditionContext &context,
                                           const GameConfig &config, bool explain) {
    auto result = evaluator.evaluate(uid, context, explain);
    if (!result)
        throw condition_error(result.error(), config, evaluator.memory());
    return *result;
}
} // namespace serakki
