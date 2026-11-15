// xoshiro128** 1.1, David Blackman and Sebastiano Vigna (2018).
// https://prng.di.unimi.it/xoshiro128starstar.c
// The authors dedicated the reference implementation to the public domain and
// grant permission to use, copy, modify and distribute it for any purpose.
// The software is provided "AS IS", without warranty of any kind.

#include "game_random/service/seeded_random.hpp"

#include <algorithm>
#include <bit>
#include <cmath>
#include <limits>
#include <stdexcept>

namespace serakki {
SeededRandom::SeededRandom(Words words) : words_(words) {
    if ((words[0] | words[1] | words[2] | words[3]) == 0)
        throw std::invalid_argument("World random state must contain a nonzero word.");
}

std::uint32_t SeededRandom::next_u32() noexcept {
    const auto result = std::rotl(words_[1] * 5U, 7) * 9U;
    const auto shifted = words_[1] << 9U;
    words_[2] ^= words_[0];
    words_[3] ^= words_[1];
    words_[1] ^= words_[2];
    words_[0] ^= words_[3];
    words_[2] ^= shifted;
    words_[3] = std::rotl(words_[3], 11);
    return result;
}

double SeededRandom::next_f64() noexcept {
    return static_cast<double>(next_u32()) / 4'294'967'296.0;
}

std::uint64_t SeededRandom::next_integer(std::uint64_t min, std::uint64_t max, bool half_open) {
    constexpr std::uint64_t max_safe = 9'007'199'254'740'991;
    if (min > max || max > max_safe || (half_open && min == max))
        throw std::invalid_argument("Random integer bounds are invalid.");
    const auto width = max - min + (half_open ? 0U : 1U);
    if (width == 0 || width > max_safe)
        throw std::invalid_argument("Random integer span exceeds the safe-integer range.");
    if (width == 1)
        return min;
    const auto offset =
        static_cast<std::uint64_t>(std::floor(next_f64() * static_cast<double>(width)));
    return std::min(half_open ? max - 1 : max, min + offset);
}

double SeededRandom::next_between(double min, double max) noexcept {
    const double width = max - min;
    const double scaled = next_f64() * width;
    const double value = scaled + min;
    if (value != max || min >= max || !std::isfinite(max))
        return value;
    return std::nextafter(max, -std::numeric_limits<double>::infinity());
}
} // namespace serakki
