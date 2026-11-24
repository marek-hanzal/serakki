#pragma once

#include <cstdint>

namespace serakki::interaction {

    struct State;

    /*
     * Advances the retirement boundary for future starts. The current view
     * is cleared for the exact gesture being retired.
     */
    void retire(State &state, std::uint64_t interaction_id) noexcept;

} // namespace serakki::interaction
