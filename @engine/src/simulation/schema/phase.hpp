#pragma once

#include <cstdint>

namespace serakki::simulation {

    /* Phase of the current simulation step. Scheduling uses it to defer new work. */
    enum class Phase : std::uint8_t { idle, jobs, intervals, atmospheres };

} // namespace serakki::simulation
