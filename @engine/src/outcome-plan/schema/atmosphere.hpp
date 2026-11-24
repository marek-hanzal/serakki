#pragma once

#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"

#include <cstdint>

namespace serakki::outcome::plan {

    /* Selects an Atmosphere for the Space captured at the Outcome origin. */
    struct Atmosphere {
        /* Exact Space identity, checked again at application time. */
        serakki::identity::Identity space = 0;

        /* Index of the admitted Atmosphere to select. */
        definition::Index atmosphere_idx = definition::kNoIndex;

        /* Transition length in milliseconds, with zero for an immediate change. */
        std::uint32_t duration_ms = 0;
    };

} // namespace serakki::outcome::plan
