#pragma once

#include "drop/schema/moved_actor.hpp"

namespace serakki::drop {

    /*
     * A Drop to a free cell.
     */
    struct Moved {
        /*
         * Relocation of the source Item.
         */
        MovedActor actor{};
    };

} // namespace serakki::drop
