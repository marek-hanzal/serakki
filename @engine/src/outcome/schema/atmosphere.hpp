#pragma once

#include "definition/schema/index.hpp"

#include <cstdint>

namespace serakki::outcome {

    /* Changes the effective Atmosphere of the Space where the effect applies. */
    struct Atmosphere {
        /* Catalog index of the admitted Atmosphere to blend to. */
        definition::Index atmosphere_idx = definition::kNoIndex;

        /* Transition length in game milliseconds. Zero applies immediately. */
        std::uint32_t duration_ms = 0;
    };

} // namespace serakki::outcome
