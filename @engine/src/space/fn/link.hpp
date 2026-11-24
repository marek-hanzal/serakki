#pragma once

#include "slot/schema/slot.hpp"

namespace serakki::space {

    struct Spaces;

    /*
     * Links a live Space between its checkpoint neighbors. Pass kNoSlot for
     * either boundary. Undo supplies the neighbors captured at retirement.
     */
    void link(Spaces &spaces, slot::Slot space_slot, slot::Slot previous_slot, slot::Slot next_slot);

    /* Detaches a Space from live traversal before its slot can be reused. */
    void unlink(Spaces &spaces, slot::Slot space_slot);

    /*
     * Links an Inventory between its owner's neighbors. A Global Space has
     * no owning Item, so it does not participate in this list.
     */
    void link_owned(Spaces &spaces, slot::Slot space_slot, slot::Slot previous_slot, slot::Slot next_slot);

    /* Detaches one Inventory and drops an owner's empty list. */
    void unlink_owned(Spaces &spaces, slot::Slot space_slot);

} // namespace serakki::space
