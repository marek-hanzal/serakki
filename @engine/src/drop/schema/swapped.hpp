#pragma once

#include "drop/schema/moved_actor.hpp"

namespace serakki::drop {

    /*
     * A Drop that exchanges two Items' Board cells.
     */
    struct Swapped {
        /*
         * Relocation of the original source.
         */
        MovedActor source{};

        /*
         * Relocation of the original occupant.
         */
        MovedActor target{};
    };

} // namespace serakki::drop
