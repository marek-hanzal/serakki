#include "outcome/fn/failure.hpp"

#include "error/fn/make.hpp"
#include "error/schema/failure.hpp"
#include "error/schema/failure_field.hpp"
#include "error/schema/failure_ref.hpp"
#include "error/schema/wire_error_code.hpp"
#include "outcome/schema/refusal.hpp"

#include <string>
#include <type_traits>
#include <utility>
#include <vector>

namespace serakki::outcome {

    using serakki::error::Failure;
    using serakki::error::FailureField;
    using serakki::error::WireErrorCode;

    Failure failure(const Refusal &refusal) {
        return std::visit(
            [&](const auto &reason) -> Failure {
                using Reason = std::decay_t<decltype(reason)>;
                if constexpr (std::is_same_v<Reason, HeldRefusal>) {
                    return error::make(
                        WireErrorCode::item_held,
                        {{FailureField::item_id, reason.item}},
                        refusal.message
                    );
                } else if constexpr (std::is_same_v<Reason, OrderRefusal>) {
                    return error::make(WireErrorCode::order_unavailable, refusal.message);
                } else if constexpr (std::is_same_v<Reason, MoveRefusal>) {
                    const char *description =
                        reason.reason == MoveRefusal::Reason::no_route ? "no-route" : "no-interaction";
                    return error::make(
                        WireErrorCode::move_blocked,
                        {{FailureField::reason, description}},
                        refusal.message
                    );
                } else if constexpr (std::is_same_v<Reason, FullRefusal>) {
                    return error::make(
                        WireErrorCode::placement_unavailable,
                        {{FailureField::reason, "board:full"}},
                        refusal.message
                    );
                } else if constexpr (std::is_same_v<Reason, SpaceRefusal>) {
                    std::vector<serakki::error::FailureRef> references;
                    if (reason.space) {
                        references.emplace_back(FailureField::space, reason.space);
                    }
                    if (reason.definition_uid) {
                        references.emplace_back(FailureField::space_uid, reason.definition_uid);
                    }
                    return error::make(WireErrorCode::space_not_found, std::move(references), refusal.message);
                } else if constexpr (std::is_same_v<Reason, DestinationRefusal>) {
                    const char *description = "full";
                    switch (reason.reason) {
                    case DestinationRefusal::Reason::missing_owner:
                        description = "missing-owner";
                        break;
                    case DestinationRefusal::Reason::missing_previous:
                        description = "missing-previous";
                        break;
                    case DestinationRefusal::Reason::self_inventory:
                        description = "self-inventory";
                        break;
                    case DestinationRefusal::Reason::full:
                        description = "full";
                        break;
                    }
                    return error::make(
                        WireErrorCode::drop_destination_unavailable,
                        {{FailureField::reason, description}},
                        refusal.message
                    );
                } else if constexpr (std::is_same_v<Reason, contact::Refusal>) {
                    return error::make(reason, refusal.message);
                }
            },
            refusal.reason
        );
    }

} // namespace serakki::outcome
