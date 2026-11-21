#include "random/service/random_service.hpp"

#include "kernel/types.hpp"

#include <bit>
#include <cassert>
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

RandomService::Word RandomService::word() noexcept {
    const Word result = std::rotl(state_[1] * 5U, 7) * 9U;
    const Word shifted = state_[1] << 9U;
    state_[2] ^= state_[0];
    state_[3] ^= state_[1];
    state_[1] ^= state_[2];
    state_[0] ^= state_[3];
    state_[2] ^= shifted;
    state_[3] = std::rotl(state_[3], 11);
    return result;
}

std::uint64_t RandomService::below(std::uint64_t count) noexcept {
    assert(count > 0);
    if (count == 1) return 0;
    const std::uint64_t sample = word();
    /*
     * Scale one word by count / 2^32. Split the range into words so the
     * product also fits for the safe-integer ranges used by quantities.
     */
    const auto whole = sample * (count >> 32U);
    const auto fraction = sample * static_cast<Word>(count);
    return whole + (fraction >> 32U);
}

std::uint64_t RandomService::integer(std::uint64_t first, std::uint64_t last, bool exclusive) {
    if (first > last || last > neon::kMaxSafeInt || (exclusive && first == last))
        throw std::invalid_argument("Invalid random integer bounds.");
    const std::uint64_t count = last - first + (exclusive ? 0ULL : 1ULL);
    if (count == 0 || count > neon::kMaxSafeInt)
        throw std::invalid_argument("Random integer span out of range.");
    return first + below(count);
}

}
