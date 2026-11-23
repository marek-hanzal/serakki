#include "random/fn/integer.hpp"

#include "kernel/types.hpp"
#include "random/fn/below.hpp"

#include <cstdint>
#include <stdexcept>

namespace serakki::random {

std::uint64_t integer(State &state, std::uint64_t first, std::uint64_t last, bool exclusive) {
    if (first > last || last > neon::kMaxSafeInt || (exclusive && first == last))
        throw std::invalid_argument("Invalid random integer bounds.");
    const std::uint64_t count = last - first + (exclusive ? 0ULL : 1ULL);
    if (count == 0 || count > neon::kMaxSafeInt)
        throw std::invalid_argument("Random integer span out of range.");
    return first + below(state, count);
}

}
