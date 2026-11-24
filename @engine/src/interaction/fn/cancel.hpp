#pragma once

#include <cstdint>

namespace serakki::session {
    struct Session;
}

namespace serakki::interaction {

    struct Pending;
    struct State;

    /*
     * Schedules retirement and releases the hold of the exact active
     * gesture in the caller's transaction. Session finalizes retirement
     * after that transaction settles.
     */
    void cancel(serakki::session::Session &session, const State &state, Pending &pending, std::uint64_t interaction_id);

} // namespace serakki::interaction
