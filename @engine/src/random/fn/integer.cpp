#include "random/fn/integer.hpp"

#include "integer/constant/max_safe.hpp"
#include "random/fn/below.hpp"

#include <cstdint>
#include <stdexcept>

namespace serakki::random {

    std::uint64_t integer(State &state, std::uint64_t first, std::uint64_t last, bool exclusive) {
        if (first > last || last > integer::kMaxSafe || (exclusive && first == last)) {
            throw std::invalid_argument("Invalid random integer bounds.");
        }
        const std::uint64_t count = last - first + (exclusive ? 0ULL : 1ULL);
        if (count == 0 || count > integer::kMaxSafe) {
            throw std::invalid_argument("Random integer span out of range.");
        }
        return first + below(state, count);
    }

} // namespace serakki::random
