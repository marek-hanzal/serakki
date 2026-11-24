#pragma once

#include <cstdint>

namespace serakki::item::reference {
    struct Board;
}

namespace serakki::session {
    struct Session;
}

namespace serakki::interaction {

    struct Pending;
    struct State;

    /*
     * Prepares a gesture for the matching unheld source. Retired starts
     * return false and an existing gesture refuses a new one. Once an attempt
     * reaches the source, a failed start retires its ID. Session publishes
     * the prepared view only after committing its hold.
     */
    [[nodiscard]] bool start(
        serakki::session::Session &session,
        const State &state,
        Pending &pending,
        std::uint64_t interaction_id,
        const serakki::item::reference::Board &source
    );

} // namespace serakki::interaction
