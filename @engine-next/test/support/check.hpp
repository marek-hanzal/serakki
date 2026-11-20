#pragma once

#include <cstdio>
#include <cstdlib>
#include <random>

namespace serakki::inline next::test {
    // Every failed proof names the regression it guards and ends the run.
    inline void require(bool condition, const char *regression) {
        if (!condition) {
            std::fprintf(stderr, "FAILED: %s\n", regression);
            std::exit(1);
        }
    }

    // Property tests draw from one fixed seed so every failure reproduces.
    inline std::mt19937_64 &random_stream() {
        static std::mt19937_64 stream(0x5e7a11u);
        return stream;
    }
} // namespace serakki::inline next::test
