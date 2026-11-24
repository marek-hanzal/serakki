#pragma once

#include "definition/schema/index.hpp"
#include "outcome/schema/operation.hpp"

namespace serakki::outcome {

    /* One authored operation with its own gate inside a sequence or roll. */
    struct Effect {
        /* Index of the author's optional Condition checked before planning the operation. */
        definition::Index available_idx = definition::kNoIndex;

        /* Operation the planner resolves when the gate passes. */
        Operation operation;
    };

} // namespace serakki::outcome
