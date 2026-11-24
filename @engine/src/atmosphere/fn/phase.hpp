#pragma once

#include "definition/schema/index.hpp"

namespace serakki::clock {
    struct Clock;
}

namespace serakki::atmosphere {

    struct Definition;

    /*
     * Returns the active phase index in the compiled table at the given game
     * time, so a Condition can compare it with its requested phase. A phase
     * takes effect at its declared start time, including during a visual blend.
     * Before the first start of the day, the last phase of the previous day
     * is still active.
     *
     * Supply an Atmosphere with at least one compiled phase.
     */
    [[nodiscard]] definition::Index phase(const Definition &definition, serakki::clock::Clock clock) noexcept;

} // namespace serakki::atmosphere
