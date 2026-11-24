#pragma once

#include "location/schema/coordinate.hpp"
#include "slot/schema/slot.hpp"

namespace serakki::space::runtime {
    struct SpaceRuntime;
}

namespace serakki::board {

    /*
     * Reads the Item slot from the live Board grid. Empty cells and coordinates
     * outside the Board return the no-slot sentinel.
     */
    [[nodiscard]] serakki::slot::Slot occupant(
        const serakki::space::runtime::SpaceRuntime &space,
        serakki::location::Coordinate x,
        serakki::location::Coordinate y
    ) noexcept;

} // namespace serakki::board
