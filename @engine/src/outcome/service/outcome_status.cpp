#include "outcome/schema/outcome_status.hpp"

#include <type_traits>

namespace serakki {
    Failure outcome_error(const OutcomeRefusal &refusal) {
        return std::visit(
            [&](const auto &reason) -> Failure {
                using Reason = std::remove_cvref_t<decltype(reason)>;
                if constexpr (std::is_same_v<Reason, HeldOutcome>) {
                    return Failure(
                        FailureTag::held,
                        {{FailureField::item_id, reason.item}},
                        refusal.message
                    );
                } else if constexpr (std::is_same_v<Reason, OrderOutcome>) {
                    return Failure(FailureTag::order, refusal.message);
                } else if constexpr (std::is_same_v<Reason, MoveOutcome>) {
                    return Failure(
                        FailureTag::move,
                        {{FailureField::reason,
                          reason.reason == MoveReason::no_route ? "no-route" : "no-interaction"}},
                        refusal.message
                    );
                } else if constexpr (std::is_same_v<Reason, FullOutcome>) {
                    return Failure(
                        FailureTag::placement,
                        {{FailureField::reason, "board:full"}},
                        refusal.message
                    );
                } else if constexpr (std::is_same_v<Reason, SpaceOutcome>) {
                    std::vector<FailureReference> data;
                    if (reason.space)
                        data.emplace_back(FailureField::space, reason.space);
                    if (reason.definition)
                        data.emplace_back(FailureField::space_uid, reason.definition);
                    return Failure(FailureTag::space, std::move(data), refusal.message);
                } else if constexpr (std::is_same_v<Reason, DestinationOutcome>) {
                    const auto message = [&] {
                        switch (reason.reason) {
                        case DestinationReason::missing_owner:
                            return "missing-owner";
                        case DestinationReason::missing_previous:
                            return "missing-previous";
                        case DestinationReason::self_inventory:
                            return "self-inventory";
                        case DestinationReason::full:
                            return "full";
                        }
                        std::unreachable();
                    }();
                    return Failure(
                        FailureTag::destination,
                        {{FailureField::reason, message}},
                        refusal.message
                    );
                } else if constexpr (std::is_same_v<Reason, InteractionOutcome>) {
                    return Failure(
                        Failure::Interaction{reason.rule,
                                             reason.receiver,
                                             reason.changed_item,
                                             reason.condition},
                        refusal.message
                    );
                } else
                    static_assert(std::is_same_v<Reason, void>);
            },
            refusal.reason
        );
    }
} // namespace serakki
