#pragma once

#include "routing/schema/step.hpp"
#include "slot/schema/slot.hpp"

#include <optional>

namespace serakki::selector {
    struct Selector;
}

namespace serakki::random {
    struct State;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::routing {

    struct Scratch;

    /*
     * Picks one step on the source Item's live Board. A selector bound during
     * Construct asks for the first hop of a shortest path to an unheld matching Item. Ties use Board
     * scan order for the target, then for the first hop.
     * Without a selector, Wander chooses among legal adjacent cells, including
     * occupied cells with a matching Apply or Receive header. It draws randomness
     * only if there is a choice. Both orthogonal neighbors must be walkable for a diagonal.
     * A missing result means no legal step. Scratch can be reused after the call.
     */
    [[nodiscard]] std::optional<Step> next(
        const serakki::session::Session &session,
        serakki::slot::Slot source_slot,
        const std::optional<serakki::selector::Selector> &target,
        serakki::random::State &random,
        Scratch &scratch
    );

} // namespace serakki::routing
