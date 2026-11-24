#pragma once

#include <cstdint>

namespace serakki::item {

    /*
     * The response to an Item's Board activation. Open shows Detail. Action
     * attempts the sole Recipe under its visibility and start conditions.
     */
    enum class Trigger : std::uint8_t { open, action };

} // namespace serakki::item
