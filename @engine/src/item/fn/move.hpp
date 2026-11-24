#pragma once

#include "location/schema/coordinate.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::session {
    struct Session;
}

namespace serakki::item {

    /* Moves an Item to an admitted cell and journals the affected location indexes. */
    void move(
        serakki::session::Session &session,
        serakki::slot::Slot item_slot,
        serakki::slot::Slot new_space_slot,
        serakki::location::Coordinate x,
        serakki::location::Coordinate y,
        bool bump_revision
    );

    /* Issues both revisions before swapping two Items on the same Board. */
    void swap(serakki::session::Session &session, serakki::slot::Slot first_slot, serakki::slot::Slot second_slot);

} // namespace serakki::item
