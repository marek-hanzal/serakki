#include "random/fn/below.hpp"

#include "random/fn/word.hpp"
#include "random/schema/state.hpp"

#include <cassert>
#include <cstdint>

namespace serakki::random {

    std::uint64_t below(State &state, std::uint64_t count) noexcept {
        assert(count > 0);
        if (count == 1) {
            return 0;
        }
        const std::uint64_t sample = word(state);
        /*
         * Scale one word by count / 2^32. Split the range into words so the
         * product also fits for the safe-integer ranges used by quantities.
         */
        const auto whole = sample * (count >> 32U);
        const auto fraction = sample * static_cast<State::Word>(count);
        return whole + (fraction >> 32U);
    }

} // namespace serakki::random
