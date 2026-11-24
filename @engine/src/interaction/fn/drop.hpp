#pragma once

#include <cstdint>

namespace serakki::drop {
    struct SemanticCommand;
}

namespace serakki::interaction::view {
    struct Target;
}

namespace serakki::interaction {

    struct Pending;
    struct State;

    /*
     * Schedules retirement for a terminal Drop and supplies the source and
     * hold from the matching live gesture. A stale or invalidated gesture
     * fails before Drop execution. Session settles the retirement even when
     * the Drop fails.
     */
    [[nodiscard]] serakki::drop::SemanticCommand drop(
        const State &state,
        Pending &pending,
        std::uint64_t interaction_id,
        const view::Target &target
    );

} // namespace serakki::interaction
