#pragma once

#include "definition/schema/def_ref.hpp"
#include "outcome/schema/compiled.hpp"
#include "outcome/schema/invalid.hpp"
#include "outcome/schema/operation.hpp"

namespace serakki::outcome {

/* One authored operation with its own gate inside a sequence or roll. */
struct Effect {
    /* Optional Condition checked before reading the operation. */
    Compiled<neon::DefRef> available = neon::DefRef{};

    /* Operation the planner resolves when the gate passes. */
    Operation operation = Invalid{};
};

}
