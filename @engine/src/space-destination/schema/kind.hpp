#pragma once

#include <cstdint>

namespace serakki::space::destination {

    /* Selects how an effect addresses a Space by instance or definition. */
    enum class Kind : std::uint8_t { previous, parent, global, inventory };

} // namespace serakki::space::destination
