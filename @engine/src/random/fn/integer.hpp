#pragma once

#include <cstdint>

namespace serakki::random {

    struct State;

    /*
     * Draws a quantity or choice index from first through last. An exclusive
     * upper bound leaves last out of the range. A range with one possible value
     * preserves the stream position. Empty or unsafe integer ranges are rejected.
     */
    [[nodiscard]] std::uint64_t integer(State &state, std::uint64_t first, std::uint64_t last, bool exclusive = false);

} // namespace serakki::random
