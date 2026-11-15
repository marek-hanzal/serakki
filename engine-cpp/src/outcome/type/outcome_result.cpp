#include "outcome/type/outcome_result.hpp"

#include "game_config/schema/game_config.hpp"
#include "game_runtime/error/engine_error.hpp"
#include "runtime_memory/service/pooled_allocator.hpp"

namespace serakki {
OutcomeStatus check_available(const RuntimeItem &item) {
    if (item.is_available())
        return {};
    return std::unexpected{
        OutcomeFailure{ItemHeldFailure{item.id}, "The Item is held by an interaction."}};
}

EngineError outcome_error(OutcomeFailure failure, const GameConfig &,
                          const std::shared_ptr<RuntimeMemory> &memory) {
    const auto text = [](Symbol uid) { return (uid).value; };
    auto error = std::visit(
        [&](const auto &reason) -> EngineError {
            using Reason = std::decay_t<decltype(reason)>;
            DomainTag tag;
            nlohmann::ordered_json data = nlohmann::ordered_json::object();
            if constexpr (std::is_same_v<Reason, ItemHeldFailure>) {
                tag = DomainTag::item_held;
                data["itemId"] = reason.item_id;
            } else if constexpr (std::is_same_v<Reason, OrderUnavailableFailure>) {
                tag = DomainTag::order_unavailable;
            } else if constexpr (std::is_same_v<Reason, MoveBlockedFailure>) {
                tag = DomainTag::move_blocked;
                data = {{"reason",
                         reason.reason == MoveFailure::no_route ? "no-route" : "no-interaction"}};
            } else if constexpr (std::is_same_v<Reason, PlacementUnavailableFailure>) {
                tag = DomainTag::placement_unavailable;
                data = {{"reason", "board:full"}};
            } else if constexpr (std::is_same_v<Reason, SpaceNotFoundFailure>) {
                tag = DomainTag::space_not_found;
                if ((reason.space != 0))
                    data["space"] = reason.space;
                if (reason.space_uid.present())
                    data["spaceUid"] = text(reason.space_uid);
            } else if constexpr (std::is_same_v<Reason, InteractionUnavailableFailure>) {
                tag = DomainTag::interaction_unavailable;
                data = {
                    {"interactionUid", text(reason.interaction_uid)},
                    {"branch", reason.branch == InteractionBranch::dragged ? "dragged" : "target"}};
                if ((reason.changed_item_id != 0)) {
                    data["detail"] = {{"reason", "subject-changed"},
                                      {"itemId", reason.changed_item_id}};
                } else {
                    nlohmann::ordered_json condition = {{"active", reason.condition.active},
                                                        {"hasHint", reason.condition.has_hint}};
                    if (reason.condition.condition_uid.present())
                        condition["conditionUid"] = text(reason.condition.condition_uid);
                    if (reason.condition.provenance.rule_set_uid.present())
                        condition["ruleSetUid"] = text(reason.condition.provenance.rule_set_uid);
                    if (reason.condition.provenance.rule_index)
                        condition["ruleIndex"] = *reason.condition.provenance.rule_index;
                    data["detail"] = {{"reason", "availability-unmet"},
                                      {"condition", std::move(condition)}};
                }
            } else if constexpr (std::is_same_v<Reason, InputRunPlanFailure>) {
                tag = DomainTag::input_run_plan_invalid;
                if ((reason.owner_item_id != 0))
                    data["ownerItemId"] = reason.owner_item_id;
                data["productionUid"] = text(reason.production_uid);
                data["inputIndex"] = reason.input_index;
                data["itemId"] = reason.item_id;
            } else if constexpr (std::is_same_v<Reason, JobOwnerBusyFailure>) {
                tag = DomainTag::job_owner_busy;
                data["ownerItemId"] = reason.owner_item_id;
                data["jobIds"] = nlohmann::ordered_json::array();
                for (std::size_t index = 0; index < reason.jobs.size(); ++index) {
                    const auto &job = reason.jobs.at(index);
                    if (job.owner_item_id == reason.owner_item_id)
                        data["jobIds"].push_back(job.id);
                }
            } else if constexpr (std::is_same_v<Reason, DropDestinationFailure>) {
                tag = DomainTag::drop_destination_unavailable;
                switch (reason.reason) {
                case DropDestinationReason::missing_owner:
                    data["reason"] = "missing-owner";
                    break;
                case DropDestinationReason::missing_previous:
                    data["reason"] = "missing-previous";
                    break;
                case DropDestinationReason::self_inventory:
                case DropDestinationReason::full:
                    data["reason"] =
                        reason.reason == DropDestinationReason::full ? "full" : "self-inventory";
                    break;
                }
            }
            return EngineError::domain(tag, std::move(data), std::string(failure.message));
        },
        failure.reason);
    error.block_ = std::allocate_shared<const OutcomeFailure>(
        PooledAllocator<OutcomeFailure>(memory), std::move(failure));
    return error;
}
} // namespace serakki
