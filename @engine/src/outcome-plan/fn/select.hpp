#pragma once

namespace neon {
struct OutcomeProgram;
}

namespace serakki::condition {
struct Scratch;
}

namespace serakki::random {
class RandomService;
}

namespace serakki::outcome::plan {

struct Context;
struct Plan;
struct Scratch;

/*
 * Replaces the Plan's effects and candidates using the pinned Context.
 * The program belongs to the Context Runtime's Config. The caller handles
 * its outer availability gate. Selection checks branch and effect gates
 * and consumes random draws in authored order before any effect writes.
 */
void select(
    const neon::OutcomeProgram &program,
    const Context &context,
    serakki::random::RandomService &random,
    serakki::condition::Scratch &condition_scratch,
    Scratch &scratch,
    Plan &plan
);

}
