#pragma once

#include <cstdio>
#include <cstdlib>

#define NEON_CHECK(cond)                                                                                     \
    do {                                                                                                     \
        if (!(cond)) {                                                                                       \
            std::fprintf(stderr, "NEON_CHECK failed at %s:%d: %s\n", __FILE__, __LINE__, #cond);             \
            std::abort();                                                                                    \
        }                                                                                                    \
    } while (false)
