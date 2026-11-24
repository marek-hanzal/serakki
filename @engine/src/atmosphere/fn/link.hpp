#pragma once

#include "slot/schema/slot.hpp"

namespace serakki::space {
    struct Spaces;
}

namespace serakki::atmosphere {

    /* Inserts a Space into the override order used by checkpoint encoding and state capture. */
    void link_override(space::Spaces &spaces, slot::Slot space_slot);

    /* Detaches a Space whose override is cleared or whose slot is being retired. */
    void unlink_override(space::Spaces &spaces, slot::Slot space_slot);

    /* Adds an override whose blend needs to advance on a future Tick. */
    void link_transition(space::Spaces &spaces, slot::Slot space_slot);

    /* Detaches a transition once its blend completes or the override is cleared. */
    void unlink_transition(space::Spaces &spaces, slot::Slot space_slot);

} // namespace serakki::atmosphere
