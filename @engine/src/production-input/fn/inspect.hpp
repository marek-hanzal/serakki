#pragma once

#include "production-input/schema/availability.hpp"
#include "slot/schema/slot.hpp"

#include <vector>

namespace neon {
struct RecipeDef;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::production::input {

struct Scratch;

/*
 * Gives Detail and Studio an owned availability result per authored input.
 * Counts use the same assignment as payment, even when only a partial
 * assignment is possible.
 */
[[nodiscard]] std::vector<Availability> inspect(
    const serakki::runtime::Runtime &runtime,
    serakki::slot::Slot owner_slot,
    const neon::RecipeDef &recipe,
    Scratch &scratch
);

}
