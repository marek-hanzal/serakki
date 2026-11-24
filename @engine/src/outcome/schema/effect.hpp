#pragma once

#include "definition/schema/reference.hpp"
#include "outcome/schema/compiled.hpp"
#include "outcome/schema/invalid.hpp"
#include "outcome/schema/operation.hpp"

namespace serakki::outcome {

/* One authored operation with its own gate inside a sequence or roll. */
struct Effect {
    /* Optional Condition checked before reading the operation. */
    Compiled<definition::Reference> available = definition::Reference{};

    /* Operation the planner resolves when the gate passes. */
    Operation operation = Invalid{};
};

}
