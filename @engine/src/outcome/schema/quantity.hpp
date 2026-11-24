#pragma once

#include <cstdint>

namespace serakki::outcome {

    /* Inclusive spawn count bounds. A single count leaves the random stream alone. */
    struct Quantity {
        /* Fewest Items the effect can spawn. */
        std::uint64_t minimum = 1;

        /* Most Items the effect can spawn. */
        std::uint64_t maximum = 1;
    };

} // namespace serakki::outcome
