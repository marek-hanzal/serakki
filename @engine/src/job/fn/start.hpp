#pragma once

#include "kernel/types.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::condition {
struct Scratch;
}

namespace serakki::job::state {
struct JobState;
}

namespace serakki::production::input {
struct Scratch;
}

namespace serakki::record {
class Records;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::job {

/*
 * Starts the selected Recipe on its live Item and captures the paid Job.
 * An Action can require the Recipe to be visible in the live snapshot.
 * The caller owns the savepoint and publication.
 */
[[nodiscard]] state::JobState start(
    serakki::runtime::Runtime &runtime,
    serakki::record::Records &records,
    serakki::slot::Slot owner_slot,
    neon::DefIdx recipe_index,
    bool require_visible,
    serakki::condition::Scratch &conditions,
    serakki::production::input::Scratch &inputs
);

}
