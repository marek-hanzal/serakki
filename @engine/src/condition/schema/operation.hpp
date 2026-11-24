#pragma once

#include <cstdint>

namespace serakki::condition {

    /* Selects the evaluator for one instruction in a flattened Condition tree. */
    enum class Operation : std::uint8_t {
        group_and,
        group_or,
        has_counter,
        counter_range,
        clock_range,
        population_range,
        pattern,
        in_space,
        atmosphere_phase,
    };

} // namespace serakki::condition
