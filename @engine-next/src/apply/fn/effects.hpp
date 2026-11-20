#pragma once

#include "apply/schema/applied.hpp"
#include "plan/schema/selected_plan.hpp"

namespace serakki::inline next {
    // A Job start an Order effect hands to production: its candidates in order,
    // each started with the frame's population as its Conditions read.
    [[nodiscard]] Applied apply_order(ApplyContext &context, const SelectedOrder &order, const OutcomeFrame &frame);
    // One Move of Self, spending the plan's Move budget.
    [[nodiscard]] Applied apply_move(ApplyContext &context, const SelectedMove &move, const OutcomeFrame &frame,
                                     std::uint32_t &budget);
} // namespace serakki::inline next
