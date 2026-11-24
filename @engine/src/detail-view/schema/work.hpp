#pragma once

#include "identity/schema/identity.hpp"

#include <cstdint>

namespace serakki::detail::view {

    /*
     * Times for the owner's active Job on this Recipe. The Detail can derive
     * progress from the two durations, including when Run while pauses work.
     */
    struct Work {
        serakki::identity::Identity id = 0;
        std::uint64_t remaining_ms = 0;
        std::uint64_t duration_ms = 0;
    };

} // namespace serakki::detail::view
