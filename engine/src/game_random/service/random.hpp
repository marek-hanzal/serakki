#pragma once

#include <algorithm>
#include <array>
#include <bit>
#include <cmath>
#include <cstdint>
#include <limits>
#include <stdexcept>

namespace serakki {
    // xoshiro128** is the public gameplay stream, not an implementation choice.
    class Random {
      public:
        using Words = std::array<std::uint32_t, 4>;

        explicit Random(Words words) : words_(words) {
            if (!(words[0] | words[1] | words[2] | words[3]))
                throw std::invalid_argument("World random state must contain a nonzero word.");
        }

        [[nodiscard]] const Words &words() const noexcept {
            return words_;
        }

        [[nodiscard]] std::uint32_t word() noexcept {
            const auto result = std::rotl(words_[1] * 5U, 7) * 9U;
            const auto shift = words_[1] << 9U;
            words_[2] ^= words_[0];
            words_[3] ^= words_[1];
            words_[1] ^= words_[2];
            words_[0] ^= words_[3];
            words_[2] ^= shift;
            words_[3] = std::rotl(words_[3], 11);
            return result;
        }

        [[nodiscard]] double unit() noexcept {
            return word() / 4'294'967'296.0;
        }

        [[nodiscard]] std::uint64_t integer(std::uint64_t first, std::uint64_t last,
                                            bool exclusive = false) {
            constexpr std::uint64_t max_safe = 9'007'199'254'740'991;
            if (first > last || last > max_safe || (exclusive && first == last))
                throw std::invalid_argument("Random integer bounds are invalid.");
            const auto count = last - first + (exclusive ? 0U : 1U);
            if (!count || count > max_safe)
                throw std::invalid_argument("Random integer span exceeds the safe-integer range.");
            if (count == 1)
                return first;
            return std::min(exclusive ? last - 1 : last,
                            first + static_cast<std::uint64_t>(
                                        std::floor(unit() * static_cast<double>(count))));
        }

        [[nodiscard]] double between(double first, double last) noexcept {
            const double width = last - first;
            const double scaled = unit() * width;
            const double result = scaled + first;
            return result == last && first < last && std::isfinite(last)
                       ? std::nextafter(last, -std::numeric_limits<double>::infinity())
                       : result;
        }

      private:
        Words words_;
    };
} // namespace serakki
