#pragma once

#include "outcome/outcome_types.hpp"

#include <optional>

namespace serakki::item::replace {
struct Replacement;
}

namespace serakki::outcome::plan {
struct Transfer;
}

namespace serakki::runtime {
class Runtime;
}

namespace serakki::counter::transfer {

/*
 * Copies a Counter and its bounds from the most recent successful Replace
 * to that Replace's exact successor. Missing capture or successor yields
 * a no-op. A hold on the matching live successor refuses the effect.
 */
[[nodiscard]] neon::OutcomeStatus apply(
    serakki::runtime::Runtime &runtime,
    const serakki::outcome::plan::Transfer &effect,
    const std::optional<serakki::item::replace::Replacement> &replacement
);

}
