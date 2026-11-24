#pragma once

#include <cstdint>

namespace serakki::outcome {

    /*
     * A Move has no next step, or its step into an occupied cell has no
     * matching contact. The reason identifies which part blocked the effect.
     */
    struct MoveRefusal {
        enum class Reason : std::uint8_t { no_route, no_interaction };

        Reason reason = Reason::no_route;
    };

} // namespace serakki::outcome
