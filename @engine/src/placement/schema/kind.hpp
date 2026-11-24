#pragma once

#include <cstdint>

namespace serakki::placement {

    /* Selects a supplied or randomly drawn anchor for searching free Board cells. */
    enum class Kind : std::uint8_t { drop, random };

} // namespace serakki::placement
