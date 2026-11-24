#pragma once

#include <cstdio>
#include <cstdlib>

#define ENGINE_CHECK(condition)                                                                                        \
    do {                                                                                                               \
        if (!(condition)) {                                                                                            \
            std::fprintf(stderr, "ENGINE_CHECK failed at %s:%d: %s\n", __FILE__, __LINE__, #condition);                \
            std::abort();                                                                                              \
        }                                                                                                              \
    } while (false)
