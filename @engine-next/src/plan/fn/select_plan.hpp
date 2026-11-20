#pragma once

#include "failure/schema/failure.hpp"
#include "plan/schema/selected_plan.hpp"
#include "random/service/random.hpp"

#include <expected>

// Selection is read-only on the World: it evaluates gates, draws from the
// stream in authored order and resolves references, then hands the effects to
// application. A draw is consumed even when the plan is later refused.
namespace serakki::inline next {
    // An interval's plan behind its own `available` gate.
    [[nodiscard]] std::expected<SelectedPlan, Failure> select_interval(const config::Interval &interval,
                                                                       const OutcomeFrame &frame, Random &random);
    // A Line's plan, which runs without a header gate when its Job completes.
    [[nodiscard]] std::expected<SelectedPlan, Failure> select_line(const config::OutcomePlan &plan,
                                                                   const OutcomeFrame &frame, Random &random);
    // An interaction branch's plan; the caller evaluates the branch gate.
    [[nodiscard]] std::expected<SelectedPlan, Failure> select_branch(const config::Branch &branch,
                                                                     const OutcomeFrame &frame, Random &random);
} // namespace serakki::inline next
