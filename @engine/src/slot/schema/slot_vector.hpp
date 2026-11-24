#pragma once

#include "slot/schema/slot.hpp"

#include <vector>

namespace serakki::slot {

    /**
     * Owned buffer of World slots. Board lookup tables index it by cell.
     * Simulation work lists reuse its capacity across steps. Each field that
     * owns a SlotVector defines what its order and entries mean.
     */
    using SlotVector = std::vector<Slot>;

} // namespace serakki::slot
