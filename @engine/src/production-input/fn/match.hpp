#pragma once

#include "production-input/schema/index.hpp"
#include "slot/schema/slot.hpp"

#include <optional>

namespace serakki::recipe {
struct Recipe;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::production::input {

struct Scratch;

/*
 * Assigns each eligible Item to at most one input. Scarcer inputs are
 * processed first, with reassignment when an existing claim blocks a path.
 * Scratch retains the assignment for every input. The returned shortage is
 * the first incomplete input in authored order.
 */
[[nodiscard]] std::optional<Index> match(
    const serakki::runtime::Runtime &runtime,
    serakki::slot::Slot owner_slot,
    const serakki::recipe::Recipe &recipe,
    Scratch &scratch
);

}
