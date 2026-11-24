#pragma once

#include "definition/schema/index.hpp"
#include "identity/schema/identity.hpp"
#include "slot/schema/slot.hpp"

#include <cstdint>

namespace serakki::production::input {

    /*
     * One eligible Board Item before matching. Its definition selects the
     * inputs it can serve, and its position and identity establish priority.
     */
    struct Source {
        /*
         * Session slot for the eventual payment claim.
         */
        serakki::slot::Slot slot = slot::kNoSlot;

        /*
         * Session identity used to break ties and identify the payment.
         */
        serakki::identity::Identity id = 0;

        /*
         * Compiled Item definition used by the input selectors.
         */
        definition::Index definition = definition::kNoIndex;

        /*
         * Column on the active Board, at most 63.
         */
        std::uint8_t x = 0;

        /*
         * Row on the active Board, at most 63.
         */
        std::uint8_t y = 0;

        /*
         * Chebyshev distance from the Recipe owner, the first ranking key.
         */
        std::uint8_t distance = 0;
    };

} // namespace serakki::production::input
