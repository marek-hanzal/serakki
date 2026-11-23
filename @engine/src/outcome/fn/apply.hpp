#pragma once

#include "outcome/outcome_types.hpp"

namespace serakki::production::input {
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

namespace serakki::outcome::plan {
struct Plan;
}

namespace serakki::outcome {

struct Scratch;

/*
 * Applies a selected plan in authored order inside the caller's
 * transaction. A retired origin ends application. The Move allowance and
 * the last Replace lineage belong to this plan's application.
 */
[[nodiscard]] neon::OutcomeStatus apply(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    const serakki::outcome::plan::Plan &plan,
    serakki::random::RandomService &random,
    Scratch &scratch,
    serakki::production::input::Scratch &inputs
);

}
