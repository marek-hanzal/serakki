#pragma once

#include "outcome/outcome_types.hpp"
#include "runtime-undo/schema/mark.hpp"

#include <cstdint>

namespace serakki::production::input {
struct Scratch;
}

namespace serakki::outcome {
struct Scratch;
}

namespace serakki::random {
class RandomService;
}

namespace serakki::record {
struct Records;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::move {

struct Selection;

/*
 * Applies one Move Outcome in the caller's transaction. With allowance left,
 * a live, unheld Self uses one evaluation before asking Routing for a step.
 * The step either relocates the Item or applies the selected contact. For a
 * contact, population predicates use the caller's mark and Move records
 * are reserved before the contact's effects.
 */
[[nodiscard]] neon::OutcomeStatus execute(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    const Selection &selection,
    serakki::runtime::undo::Mark population_mark,
    serakki::random::RandomService &random,
    std::uint16_t &remaining_moves,
    serakki::outcome::Scratch &scratch,
    serakki::production::input::Scratch &inputs
);

}
