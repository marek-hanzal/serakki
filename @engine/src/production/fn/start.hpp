#pragma once

#include "definition/schema/index.hpp"
#include "production/schema/start_refusal.hpp"
#include "slot/schema/slot.hpp"

#include <expected>

namespace serakki::condition {
    struct Context;
    struct Scratch;
} // namespace serakki::condition

namespace serakki::production::input {
    struct Scratch;
}

namespace serakki::record {
    struct Records;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::production {

    /*
     * Admits a paid Job in the caller's transaction. Gates read the supplied
     * snapshot, while owner admission and material allocation use live state.
     * The Job start Record precedes its material consumption. Returns the Job
     * slot after payment or the prioritized refusal before any writes.
     */
    [[nodiscard]] std::expected<serakki::slot::Slot, StartRefusal> start(
        serakki::session::Session &session,
        serakki::record::Records &records,
        serakki::slot::Slot owner_slot,
        definition::Index recipe_index,
        const serakki::condition::Context &gate_context,
        serakki::condition::Scratch &condition_scratch,
        serakki::production::input::Scratch &inputs
    );

} // namespace serakki::production
