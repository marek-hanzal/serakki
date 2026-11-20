#pragma once

#include <cstdint>

namespace serakki::inline next {
    // The largest integer a JS number holds exactly: the range of every persisted
    // identity, sequence, count and millisecond duration.
    inline constexpr std::uint64_t safe_integer = (std::uint64_t{1} << 53) - 1;
} // namespace serakki::inline next
