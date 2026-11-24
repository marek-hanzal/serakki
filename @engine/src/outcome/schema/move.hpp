#pragma once

#include "selector/schema/selector.hpp"

#include <optional>

namespace serakki::outcome {

    /* Moves captured Self by targeted routing or Wander. */
    struct Move {
        /* Selects a target on the same Board. Omission selects Wander. */
        std::optional<selector::Selector> target;
    };

} // namespace serakki::outcome
