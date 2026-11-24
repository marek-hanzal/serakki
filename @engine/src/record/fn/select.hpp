#pragma once

#include "identity/schema/identity.hpp"

#include <cstdint>
#include <vector>

namespace serakki::session {
    struct Session;
}

namespace serakki::record {

    struct Records;
    struct Scratch;

    /*
     * Selects the command records that describe the settled Session, in their
     * original order. The pre-command identity cursor distinguishes entities
     * created during the command. A Job started and ended in the same command
     * keeps its start. Intermediate navigations are replaced by one appended
     * record from before_space to the final Space, if it changed.
     *
     * Replaces published with indices into records for presentation and SKB3.
     */
    void select(
        const serakki::session::Session &session,
        Records &records,
        serakki::identity::Identity before_space,
        serakki::identity::Identity base_cursor,
        std::vector<std::uint32_t> &published,
        Scratch &scratch
    );

} // namespace serakki::record
