#pragma once

#include "apply/schema/applied.hpp"
#include "plan/schema/selected_plan.hpp"

namespace serakki::inline next {
    // Applies a selected plan to the live World in plan order and stops at the
    // first refusal; the caller's savepoint rolls a refused plan back. Effects
    // of a plan whose origin Space is gone are dropped; an effect whose anchor
    // Space is gone is skipped.
    [[nodiscard]] Applied apply_plan(ApplyContext &context, const SelectedPlan &plan, const OutcomeFrame &frame);
} // namespace serakki::inline next
