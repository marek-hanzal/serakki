#pragma once

#include "drop/schema/command.hpp"
#include "drop/schema/result.hpp"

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

namespace serakki::runtime {
class Runtime;
}

namespace serakki::drop {

/*
 * Settles a Drop within the caller's command transaction. A matching hold
 * is released before classification. A relocation, swap or contact writes
 * Records for publication and returns the references needed by the reply.
 */
[[nodiscard]] Result execute(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    const Command &command,
    serakki::random::RandomService &random,
    serakki::condition::Scratch &condition_scratch,
    serakki::outcome::plan::Scratch &plan_scratch,
    neon::OutcomeExecutor &executor
);

}
