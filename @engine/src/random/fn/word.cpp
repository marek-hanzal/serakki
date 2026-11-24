#include "random/fn/word.hpp"

#include "random/schema/state.hpp"

#include <bit>

namespace serakki::random {

    State::Word word(State &state) noexcept {
        auto &words = state.words;
        const State::Word result = std::rotl(words[1] * 5U, 7) * 9U;
        const State::Word shifted = words[1] << 9U;
        words[2] ^= words[0];
        words[3] ^= words[1];
        words[1] ^= words[2];
        words[0] ^= words[3];
        words[2] ^= shifted;
        words[3] = std::rotl(words[3], 11);
        return result;
    }

} // namespace serakki::random
