#pragma once

#include <cstdint>

namespace serakki::interaction::view {

    /*
     * Categorizes why the observed source can no longer settle a gesture.
     * The publication carries this reason until the host retires the interaction.
     */
    enum class Invalidation : std::uint8_t { none, unavailable, moved };

} // namespace serakki::interaction::view
