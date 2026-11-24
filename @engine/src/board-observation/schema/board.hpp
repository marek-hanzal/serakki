#pragma once

#include "board-observation/schema/actor.hpp"
#include "identity/schema/identity.hpp"

#include <cstdint>
#include <vector>

namespace serakki::board::observation {

    /*
     * The host's previously applied Board. Its generation and Space
     * allow the engine to select effects the host can apply to that view.
     */
    struct Board {
        std::uint64_t epoch = 0;
        serakki::identity::Identity space = 0;
        std::vector<Actor> actors;
    };

} // namespace serakki::board::observation
