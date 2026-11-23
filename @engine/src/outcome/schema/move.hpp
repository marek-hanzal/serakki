#pragma once

#include "outcome/schema/compiled.hpp"
#include "selector/schema/selector.hpp"

#include <optional>

namespace serakki::outcome {

/* Moves captured Self by targeted routing or Wander. */
struct Move {
    /* Selects a target on the same Board. Omission selects Wander. */
    Compiled<std::optional<selector::Selector>> target = std::optional<selector::Selector>{};
};

}
