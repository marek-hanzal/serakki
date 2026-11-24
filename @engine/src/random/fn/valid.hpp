#pragma once

#include "random/schema/state.hpp"

namespace serakki::random {

    /*
     * Checks the words read from a seed or checkpoint. Four zero words would
     * keep the generator at zero indefinitely.
     */
    [[nodiscard]] constexpr bool valid(const State::Words &words) noexcept {
        return (words[0] | words[1] | words[2] | words[3]) != 0;
    }

} // namespace serakki::random
