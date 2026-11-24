#pragma once

#include <cstdint>

namespace serakki::integer {

    /*
     * Largest integer magnitude carried exactly between the engine and its
     * JavaScript hosts. SKB3 uses this bound for safe-integer fields, including
     * identities, times and sequences, and for signed Config integers.
     */
    inline constexpr std::uint64_t kMaxSafe = 9'007'199'254'740'991ULL;

} // namespace serakki::integer
