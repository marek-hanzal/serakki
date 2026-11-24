#pragma once

#include "identity/schema/identity.hpp"

#include <cstdint>

namespace serakki::session::state {

    /*
     * A running Job's saved duration exceeds the wire range, or its
     * remaining time exceeds the duration. The original values explain
     * the failure before restore could derive a deadline.
     */
    struct JobTimeIssue {
        identity::Identity job = 0;
        std::uint64_t duration_ms = 0;
        std::uint64_t remaining_ms = 0;
    };

} // namespace serakki::session::state
