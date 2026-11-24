#pragma once

namespace serakki::outcome {
    struct Program;
}

namespace serakki::condition {
    struct Scratch;
}

namespace serakki::random {
    struct State;
}

namespace serakki::outcome::plan {

    struct Context;
    struct Plan;
    struct Scratch;

    /*
     * Replaces the Plan's effects and candidates using the pinned Context.
     * The program belongs to the Context Session's Config. The caller handles
     * its outer availability gate. Selection checks branch and effect gates
     * and consumes random draws in authored order before any effect writes.
     */
    void select(
        const outcome::Program &program,
        const Context &context,
        serakki::random::State &random,
        serakki::condition::Scratch &condition_scratch,
        Scratch &scratch,
        Plan &plan
    );

} // namespace serakki::outcome::plan
