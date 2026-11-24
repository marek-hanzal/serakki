#pragma once

#include <cstdint>

namespace serakki::selector {

    /* Chooses which definition table constrains the match. Any has no target. */
    enum class Kind : std::uint8_t { any, item, group };

} // namespace serakki::selector
