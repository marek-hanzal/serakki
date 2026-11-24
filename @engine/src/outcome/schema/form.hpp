#pragma once

#include <cstdint>

namespace serakki::outcome {

    /* Selects a sequence of effects, independent rolls, or a weighted choice. */
    enum class Form : std::uint8_t { sequence, rolls, weighted };

} // namespace serakki::outcome
