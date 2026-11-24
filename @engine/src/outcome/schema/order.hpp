#pragma once

#include "definition/schema/index.hpp"

#include <cstdint>
#include <optional>

namespace serakki::query {
    enum class Reach : std::uint8_t;
}

namespace serakki::outcome {

    /* Requests production on Self or another eligible producer. */
    struct Order {
        /* Recipe index bound after all Item Recipes are registered. */
        definition::Index recipe_idx = definition::kNoIndex;

        /* Query reach for the Recipe's Item definition. Omission uses captured Self. */
        std::optional<query::Reach> reach;
    };

} // namespace serakki::outcome
