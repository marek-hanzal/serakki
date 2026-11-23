#pragma once

#include "kernel/types.hpp"
#include "outcome/outcome_types.hpp"

namespace serakki::outcome::plan {
struct Placement;
}

namespace serakki::placement {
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

namespace serakki::outcome::placement {

/*
 * Applies one selected Placement within the caller's transaction. Finds
 * the live destination, plans distinct cells, then relocates the captured
 * Self or spawns the selected Items in plan order. The caller settles any
 * Space initialization, placement writes and Records with the Outcome.
 */
[[nodiscard]] neon::OutcomeStatus apply(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    const serakki::outcome::plan::Placement &effect,
    neon::DefIdx expected_definition,
    serakki::random::RandomService &random,
    serakki::placement::Scratch &scratch
);

}
