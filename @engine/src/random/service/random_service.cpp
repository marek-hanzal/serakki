#include "random/service/random_service.hpp"

#include "kernel/types.hpp"

#include <algorithm>
#include <bit>
#include <cmath>
#include <cstdint>
#include <stdexcept>

namespace serakki::random {

RandomService::RandomService(Words words) : state_(words) {
    if ((state_[0] | state_[1] | state_[2] | state_[3]) == 0)
        throw std::invalid_argument("Random state must contain a nonzero word.");
}

const RandomService::Words &RandomService::words() const noexcept {
    return state_;
}

std::uint32_t RandomService::word() noexcept {
    const std::uint32_t result = std::rotl(state_[1] * 5U, 7) * 9U;
    const std::uint32_t shifted = state_[1] << 9U;
    state_[2] ^= state_[0];
    state_[3] ^= state_[1];
    state_[1] ^= state_[2];
    state_[0] ^= state_[3];
    state_[2] ^= shifted;
    state_[3] = std::rotl(state_[3], 11);
    return result;
}

double RandomService::unit() noexcept {
    return static_cast<double>(word()) / 4'294'967'296.0;
}

std::uint64_t RandomService::integer(std::uint64_t first, std::uint64_t last, bool exclusive) {
    if (first > last || last > neon::kMaxSafeInt || (exclusive && first == last))
        throw std::invalid_argument("Invalid random integer bounds.");
    const std::uint64_t count = last - first + (exclusive ? 0ULL : 1ULL);
    if (count == 0 || count > neon::kMaxSafeInt)
        throw std::invalid_argument("Random integer span out of range.");
    if (count == 1) return first;
    const std::uint64_t upper = exclusive ? last - 1 : last;
    return std::min(upper, first + static_cast<std::uint64_t>(std::floor(unit() * static_cast<double>(count))));
}

}
