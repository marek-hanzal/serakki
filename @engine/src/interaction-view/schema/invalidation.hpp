#pragma once

#include <cstdint>

namespace serakki::interaction::view {

/*
 * Categorizes why the observed source can no longer settle a gesture.
 * Presentation publishes this until the host retires the interaction.
 */
enum class Invalidation : std::uint8_t { none, unavailable, moved };

}
