#include "outcome/fn/failure.hpp"

#include "error/failure.hpp"
#include "outcome/outcome_types.hpp"

#include <string>
#include <type_traits>
#include <utility>
#include <variant>
#include <vector>

namespace serakki::outcome {

using neon::Failure;
using neon::FailureField;
using neon::WireErrorCode;

Failure failure(const neon::OutcomeRefusal &refusal) {
    return std::visit(
        [&](const auto &reason) -> Failure {
            using Reason = std::decay_t<decltype(reason)>;
            if constexpr (std::is_same_v<Reason, neon::HeldRefusal>) {
                return Failure(WireErrorCode::item_held, {{FailureField::item_id, reason.item}}, refusal.message);
            } else if constexpr (std::is_same_v<Reason, neon::OrderRefusal>) {
                return Failure(WireErrorCode::order_unavailable, refusal.message);
            } else if constexpr (std::is_same_v<Reason, neon::MoveRefusal>) {
                return Failure(
                    WireErrorCode::move_blocked,
                    {{FailureField::reason, reason.reason == neon::MoveBlockReason::no_route ? "no-route" : "no-interaction"}},
                    refusal.message
                );
            } else if constexpr (std::is_same_v<Reason, neon::FullRefusal>) {
                return Failure(
                    WireErrorCode::placement_unavailable,
                    {{FailureField::reason, "board:full"}},
                    refusal.message
                );
            } else if constexpr (std::is_same_v<Reason, neon::SpaceRefusal>) {
                std::vector<neon::FailureRef> references;
                if (reason.space) references.emplace_back(FailureField::space, reason.space);
                if (reason.def_uid) references.emplace_back(FailureField::space_uid, reason.def_uid);
                return Failure(WireErrorCode::space_not_found, std::move(references), refusal.message);
            } else if constexpr (std::is_same_v<Reason, neon::DestRefusal>) {
                const char *description = "full";
                switch (reason.reason) {
                case neon::DestFailReason::missing_owner: description = "missing-owner"; break;
                case neon::DestFailReason::missing_previous: description = "missing-previous"; break;
                case neon::DestFailReason::self_inventory: description = "self-inventory"; break;
                case neon::DestFailReason::full: description = "full"; break;
                }
                return Failure(
                    WireErrorCode::drop_destination_unavailable,
                    {{FailureField::reason, description}},
                    refusal.message
                );
            } else if constexpr (std::is_same_v<Reason, neon::InteractionRefusal>) {
                return Failure(
                    neon::InteractionFailureDetail{reason.rule_uid, reason.receiver, reason.changed_item, reason.condition},
                    refusal.message
                );
            }
        },
        refusal.reason
    );
}

}
