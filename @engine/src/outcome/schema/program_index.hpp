#pragma once

#include <cstdint>
#include <limits>

namespace serakki::outcome {

    /*
     * Position of a compiled Outcome program in Catalog::programs. Recipes,
     * Intervals and Contact branches use it to select their program directly.
     */
    using ProgramIndex = std::uint32_t;

    /*
     * Reserved value for Recipe and Interval definitions before compilation
     * binds their required Outcome program.
     */
    inline constexpr ProgramIndex kNoProgram = std::numeric_limits<ProgramIndex>::max();

} // namespace serakki::outcome
