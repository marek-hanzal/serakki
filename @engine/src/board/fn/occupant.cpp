#include "board/fn/occupant.hpp"

#include "location/schema/coordinate.hpp"
#include "slot/schema/slot.hpp"
#include "space-runtime/schema/space_runtime.hpp"

#include <cstddef>

namespace serakki::board {

    using serakki::location::Coordinate;
    using serakki::slot::Slot;
    using serakki::space::runtime::SpaceRuntime;

    Slot occupant(const SpaceRuntime &space, Coordinate x, Coordinate y) noexcept {
        if (x >= space.width || y >= space.height) {
            return slot::kNoSlot;
        }
        return space.cells[static_cast<std::size_t>(y) * space.width + x];
    }

} // namespace serakki::board
