#include "outcome/schema/outcome_status.hpp"

#include <type_traits>

namespace serakki::next {
Failure outcome_error(const OutcomeRefusal &refusal) {
    return std::visit(
        [&](const auto &reason) -> Failure {
            using Reason = std::remove_cvref_t<decltype(reason)>;
            auto data = nlohmann::ordered_json::object();
            FailureTag tag;
            if constexpr (std::is_same_v<Reason, HeldOutcome>) {
                tag = FailureTag::held;
                data["itemId"] = reason.item;
            } else if constexpr (std::is_same_v<Reason, OrderOutcome>) {
                tag = FailureTag::order;
            } else if constexpr (std::is_same_v<Reason, MoveOutcome>) {
                tag = FailureTag::move;
                data["reason"] =
                    reason.reason == MoveReason::no_route ? "no-route" : "no-interaction";
            } else if constexpr (std::is_same_v<Reason, FullOutcome>) {
                tag = FailureTag::placement;
                data["reason"] = "board:full";
            } else if constexpr (std::is_same_v<Reason, SpaceOutcome>) {
                tag = FailureTag::space;
                if (reason.space)
                    data["space"] = reason.space;
                if (reason.definition)
                    data["spaceUid"] = reason.definition;
            } else if constexpr (std::is_same_v<Reason, DestinationOutcome>) {
                tag = FailureTag::destination;
                switch (reason.reason) {
                case DestinationReason::missing_owner:
                    data["reason"] = "missing-owner";
                    break;
                case DestinationReason::missing_previous:
                    data["reason"] = "missing-previous";
                    break;
                case DestinationReason::self_inventory:
                    data["reason"] = "self-inventory";
                    break;
                case DestinationReason::full:
                    data["reason"] = "full";
                    break;
                }
            } else if constexpr (std::is_same_v<Reason, InteractionOutcome>) {
                tag = FailureTag::interaction;
                data["interactionUid"] = reason.rule;
                data["branch"] = reason.receiver ? "target" : "dragged";
                if (reason.changed_item)
                    data["detail"] = {{"reason", "subject-changed"},
                                      {"itemId", reason.changed_item}};
                else {
                    nlohmann::ordered_json condition{{"active", reason.condition.active},
                                                     {"hasHint", reason.condition.has_hint}};
                    if (reason.condition.condition_uid)
                        condition["conditionUid"] = reason.condition.condition_uid;
                    if (reason.condition.witness.group_uid)
                        condition["ruleSetUid"] = reason.condition.witness.group_uid;
                    if (reason.condition.witness.rule_index != missing_catalog_slot)
                        condition["ruleIndex"] = reason.condition.witness.rule_index;
                    data["detail"] = {{"reason", "availability-unmet"},
                                      {"condition", std::move(condition)}};
                }
            } else
                static_assert(std::is_same_v<Reason, void>);
            return Failure(tag, std::move(data), refusal.message);
        },
        refusal.reason);
}
} // namespace serakki::next
