#pragma once

#include "random/schema/state.hpp"

namespace serakki::random {

    /*
     * Draws one 32-bit sample and advances the stream once. The next draw or
     * checkpoint starts from the updated words.
     */
    [[nodiscard]] State::Word word(State &state) noexcept;

} // namespace serakki::random
