#pragma once

#include "apply/fn/reference.hpp"
#include "apply/schema/activation.hpp"
#include "apply/schema/applied.hpp"
#include "checkpoint/schema/checkpoint.hpp"

#include <expected>

namespace serakki::inline next {
    // Tool production: any Line of the owner starts or cancels, whatever its
    // visibility, Item UI or runWhile; refusals surface as typed failures.
    [[nodiscard]] std::expected<JobState, Failure> tool_start(ApplyContext &context, Identity owner, Uid line);
    [[nodiscard]] std::expected<bool, Failure> tool_cancel(ApplyContext &context, Identity owner, Identity job);

    // Player production on a Board Item the caller identified by definition and
    // location: the Item's UI and the Line's visibility, gates and hold control
    // it first, and an uncontrollable Line reports a control failure.
    [[nodiscard]] std::expected<JobState, Failure> player_start(ApplyContext &context, Identity owner, Uid owner_uid,
                                                                const Location &location, Uid line);
    [[nodiscard]] std::expected<bool, Failure> player_cancel(ApplyContext &context, Identity owner, Uid owner_uid,
                                                             const Location &location, Identity job);

    // Activates a Board Item: an action Item with one visible Line starts it;
    // anything else only opens its Detail. Only a held owner refuses.
    [[nodiscard]] std::expected<ActivationResult, Failure> activate_item(ApplyContext &context,
                                                                         const ItemReference &item);
} // namespace serakki::inline next
