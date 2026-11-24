#pragma once

#include "condition/schema/result.hpp"
#include "definition/schema/index.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::condition {
    struct Scratch;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::production {

    /*
     * Reads one bound Recipe gate against its live owner. An omitted gate is
     * open. Detail and Studio can request the blocking rule for display.
     */
    [[nodiscard]] serakki::condition::Result gate(
        serakki::session::Session &session,
        serakki::slot::Slot owner_slot,
        definition::Index condition_index,
        serakki::condition::Scratch &scratch,
        bool explain = false
    );

} // namespace serakki::production
