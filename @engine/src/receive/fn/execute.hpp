#pragma once

namespace neon {
class ConditionEvaluator;
class OutcomeExecutor;
class OutcomePlanner;
}

namespace serakki::random {
class RandomService;
}

namespace serakki::record {
class Records;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::receive {

struct Command;
struct Result;

/*
 * Settles internal.applyReceive against the live Runtime. Admits the two
 * exact, unheld participants and applies their selected contact under the
 * caller's command transaction. Records keep the original snapshots and
 * the survivors so the reply can be written after settlement.
 */
[[nodiscard]] Result execute(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    const Command &command,
    serakki::random::RandomService &random,
    neon::ConditionEvaluator &conditions,
    neon::OutcomePlanner &planner,
    neon::OutcomeExecutor &executor
);

}
