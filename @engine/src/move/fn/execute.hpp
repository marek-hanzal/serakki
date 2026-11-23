#pragma once

#include "outcome/outcome_types.hpp"
#include "runtime-undo/schema/mark.hpp"

#include <cstdint>

namespace neon {
class OutcomeExecutor;
}

namespace serakki::outcome::plan {
struct Scratch;
}

namespace serakki::condition {
struct Scratch;
}

namespace serakki::random {
class RandomService;
}

namespace serakki::record {
class Records;
}

namespace serakki::routing {
struct Scratch;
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
    serakki::routing::Scratch &scratch,
    serakki::condition::Scratch &condition_scratch,
    serakki::outcome::plan::Scratch &plan_scratch,
    neon::OutcomeExecutor &executor
);

}
