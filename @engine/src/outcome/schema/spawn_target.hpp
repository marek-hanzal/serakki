#pragma once

#include "definition/schema/reference.hpp"

#include <cstdint>

namespace serakki::outcome {

    /* Explicit cell for a spawn, resolved against the live Space at application. */
    struct SpawnTarget {
        /* Authored definition of the Global Space containing the cell. */
        definition::Reference space{};

        /* Column of the target cell. */
        std::uint64_t x = 0;

        /* Row of the target cell. */
        std::uint64_t y = 0;
    };

} // namespace serakki::outcome
