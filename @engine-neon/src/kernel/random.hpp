#pragma once

#include "kernel/types.hpp"

#include <algorithm>
#include <array>
#include <bit>
#include <cmath>
#include <cstdint>
#include <limits>
#include <stdexcept>

namespace neon {

// Public gameplay randomness contract: xoshiro128** stream.
class Random {
  public:
    using Words = std::array<std::uint32_t, 4>;

    explicit Random(Words words) : s_(words) {
        if ((s_[0] | s_[1] | s_[2] | s_[3]) == 0)
            throw std::invalid_argument("Random state must contain a nonzero word.");
    }

    [[nodiscard]] const Words &words() const noexcept { return s_; }

    [[nodiscard]] std::uint32_t word() noexcept {
        const std::uint32_t result = std::rotl(s_[1] * 5U, 7) * 9U;
        const std::uint32_t t = s_[1] << 9U;
        s_[2] ^= s_[0];
        s_[3] ^= s_[1];
        s_[1] ^= s_[2];
        s_[0] ^= s_[3];
        s_[2] ^= t;
        s_[3] = std::rotl(s_[3], 11);
        return result;
    }

    [[nodiscard]] double unit() noexcept {
        return static_cast<double>(word()) / 4'294'967'296.0;
    }

    [[nodiscard]] std::uint64_t integer(std::uint64_t first, std::uint64_t last, bool exclusive = false) {
        if (first > last || last > kMaxSafeInt || (exclusive && first == last))
            throw std::invalid_argument("Invalid random integer bounds.");
        const std::uint64_t count = last - first + (exclusive ? 0ULL : 1ULL);
        if (count == 0 || count > kMaxSafeInt)
            throw std::invalid_argument("Random integer span out of range.");
        if (count == 1) return first;
        const std::uint64_t upper = exclusive ? last - 1 : last;
        return std::min(upper, first + static_cast<std::uint64_t>(std::floor(unit() * static_cast<double>(count))));
    }

    friend bool operator==(const Random &, const Random &) noexcept = default;

  private:
    Words s_;
};

} // namespace neon
