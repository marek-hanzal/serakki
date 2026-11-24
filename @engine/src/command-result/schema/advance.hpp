#pragma once

#include <cstdint>

namespace serakki::command::result {

    /*
     * Carries both Tick count for publication and elapsed simulation ms for the reply.
     */
    struct AdvanceResult {
        std::uint64_t steps = 0;
        std::uint64_t simulated_ms = 0;
    };

} // namespace serakki::command::result
