#pragma once

#include <cstdint>

namespace serakki::random {

    struct State;

    /*
     * Picks a ticket in [0, count) for a positive count. One possible ticket
     * preserves the stream position. Multiple tickets spend one draw.
     */
    [[nodiscard]] std::uint64_t below(State &state, std::uint64_t count) noexcept;

} // namespace serakki::random
