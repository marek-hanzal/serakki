#pragma once

#include "condition/schema/atmosphere_phase.hpp"
#include "condition/schema/clock_range.hpp"
#include "condition/schema/counter_range.hpp"
#include "condition/schema/has_counter.hpp"
#include "condition/schema/in_space.hpp"
#include "condition/schema/pattern.hpp"
#include "condition/schema/population_range.hpp"

#include <variant>

namespace serakki::condition {

    /*
     * Typed data for a leaf. Instructions store an index into this table
     * so skipping groups only walks small instruction entries.
     */
    using Operand = std::variant<
        std::monostate,
        HasCounter,
        CounterRange,
        ClockRange,
        PopulationRange,
        Pattern,
        InSpace,
        AtmospherePhase>;

} // namespace serakki::condition
