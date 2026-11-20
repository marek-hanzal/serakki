#pragma once

#include "apply/schema/applied.hpp"
#include "condition/fn/evaluate_condition.hpp"

#include <optional>

namespace serakki::inline next {
    // A start's expected refusals, which change nothing.
    struct Started {
        enum class Refusal : std::uint8_t { held, busy, available, run_while, shortage };
        Identity job = 0;
        std::optional<Refusal> refusal;
        Identity busy_job = 0;
        std::uint32_t shortage = 0;
    };

    // Starts a Line on its owner: both gates are evaluated first, then input
    // quantities admitted, then the held, busy, gate and material refusals in that
    // order against the live World. A start issues the Job identity, pays every
    // claimed material tree and reports its start before the payment. The gates
    // read `facts` as the caller gives them, with the owner as their author.
    [[nodiscard]] std::expected<Started, Failure> start_line(ApplyContext &context, std::uint32_t owner,
                                                             std::uint32_t recipe, ConditionFacts facts);

    // A start refusal as a command reports it.
    [[nodiscard]] Failure start_failure(const Started &started, Identity owner, Uid line);

    // Cancels a Job without refund; a held owner refuses.
    [[nodiscard]] bool cancel_job(ApplyContext &context, std::uint32_t job);
} // namespace serakki::inline next
