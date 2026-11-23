#pragma once

#include "outcome/outcome_types.hpp"
#include "runtime-undo/schema/mark.hpp"
#include "slot/schema/slot.hpp"

namespace neon {
class OutcomeExecutor;
struct InteractionDef;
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

namespace serakki::contact {

/*
 * Applies a selected contact to its source and target slots. Both branches
 * select Outcomes before the first write. Population predicates use the
 * caller's mark, while Self and contact context use the pre-contact state.
 * The rule owner's side runs first. If application fails, the Runtime
 * savepoint rolls back and the branch Records are discarded. The caller
 * owns the contact record and settles random draws with the command.
 */
[[nodiscard]] neon::OutcomeStatus apply(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::runtime::undo::Mark population_mark,
    serakki::slot::Slot source_slot,
    serakki::slot::Slot target_slot,
    const neon::InteractionDef &rule,
    serakki::random::RandomService &random,
    serakki::condition::Scratch &condition_scratch,
    serakki::outcome::plan::Scratch &plan_scratch,
    neon::OutcomeExecutor &executor
);

}
