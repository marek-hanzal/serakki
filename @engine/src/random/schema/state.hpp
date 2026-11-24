#pragma once

#include <array>
#include <cstdint>

namespace serakki::random {

    /*
     * The position of the Session's xoshiro128** stream. A command advances a
     * copy so the Session adopts its draws only when the command commits.
     */
    struct State {
        /* One generator word. Its width defines the rotations and sample range. */
        using Word = std::uint32_t;
        using Words = std::array<Word, 4>;

        /*
         * The four words in checkpoint order. A seed or checkpoint must supply
         * at least one nonzero word so the stream can advance.
         */
        Words words;
    };

} // namespace serakki::random
