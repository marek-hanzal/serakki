#pragma once

#include "kernel/types.hpp"

namespace neon {
struct AtmosphereDef;
}

namespace serakki::clock {
struct Clock;
}

namespace serakki::atmosphere {

/*
 * Returns the active phase index in the compiled table at the given game
 * time, so a Condition can compare it with its requested phase. A phase
 * takes effect at its declared start time, including during a visual blend.
 * Before the first start of the day, the last phase of the previous day
 * is still active.
 *
 * Supply an Atmosphere with at least one compiled phase.
 */
[[nodiscard]] neon::DefIdx phase(const neon::AtmosphereDef &atmosphere, serakki::clock::Clock clock) noexcept;

}
