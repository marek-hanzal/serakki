#pragma once

#include "kernel/types.hpp"
#include "location/schema/coordinate.hpp"

namespace serakki::space {

/*
 * One Item to spawn when a Space initializes or resets. Compiling the
 * placement binds the authored Item UID and admits its cell once.
 */
struct Placement {
    /* Index in the compiled Item catalog used to spawn the Item. */
    neon::DefIdx item_index = neon::kNoDef;

    /* Column on the new Board. */
    serakki::location::Coordinate x = 0;

    /* Row on the new Board. */
    serakki::location::Coordinate y = 0;
};

}
