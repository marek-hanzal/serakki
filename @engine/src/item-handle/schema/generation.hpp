#pragma once

#include <cstdint>

namespace serakki::item::handle {

    /* Incarnation of an Item slot, incremented when a live Item takes that slot. */
    using Generation = std::uint32_t;

} // namespace serakki::item::handle
