#pragma once

#include "slot/schema/slot.hpp"

namespace serakki::recipe {
struct Recipe;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::production::input {

struct Scratch;

/*
 * Reports whether all of a Recipe's material inputs can be filled together.
 * A single input only needs a bounded count, while overlapping inputs need
 * a disjoint assignment.
 */
[[nodiscard]] bool ready(
    const serakki::runtime::Runtime &runtime,
    serakki::slot::Slot owner_slot,
    const serakki::recipe::Recipe &recipe,
    Scratch &scratch
);

}
