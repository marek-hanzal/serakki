#pragma once

#include "invariant/fn/fatal.hpp"
#include "numeric/constant/safe_integer.hpp"

#include <algorithm>
#include <array>
#include <bit>
#include <cmath>
#include <cstdint>

namespace serakki::inline next {
    // The world's gameplay stream. xoshiro128**, its draw order and its skips
    // are gameplay contract: a choice among one value and a certain or
    // impossible chance consume no draw. A command draws from its own fork and
    // commits it whole, so the stream is never copied implicitly.
    class Random {
      public:
        using Words = std::array<std::uint32_t, 4>;

        // Admitted words hold at least one nonzero word.
        explicit Random(Words words) noexcept : words_(words) {
            SK_ASSERT(words != Words{});
        }
        Random(const Random &) = delete;
        Random &operator=(const Random &) = delete;
        Random(Random &&) noexcept = default;
        Random &operator=(Random &&) noexcept = default;

        [[nodiscard]] Random fork() const noexcept {
            return Random{words_};
        }

        [[nodiscard]] const Words &words() const noexcept {
            return words_;
        }

        [[nodiscard]] std::uint32_t word() noexcept {
            const auto result = std::rotl(words_[1] * 5u, 7) * 9u;
            const auto shift = words_[1] << 9u;
            words_[2] ^= words_[0];
            words_[3] ^= words_[1];
            words_[1] ^= words_[2];
            words_[0] ^= words_[3];
            words_[2] ^= shift;
            words_[3] = std::rotl(words_[3], 11);
            return result;
        }

        // A draw in [0, 1) with 32-bit resolution.
        [[nodiscard]] double unit() noexcept {
            return word() / 4'294'967'296.0;
        }

        // An integer in [minimum, maximum]. Spans are safe-integer counts, so
        // callers refuse [0, 2^53 - 1] before drawing. The scaled draw is clamped
        // because the product can round up to the span for spans beyond 2^21.
        [[nodiscard]] std::uint64_t integer(std::uint64_t minimum, std::uint64_t maximum) noexcept {
            SK_ASSERT(minimum <= maximum && maximum <= safe_integer && maximum - minimum < safe_integer);
            const auto span = maximum - minimum + 1;
            if (span == 1)
                return minimum;
            return minimum + std::min(span - 1, static_cast<std::uint64_t>(std::floor(unit() * static_cast<double>(span))));
        }

        // An index among `count` choices.
        [[nodiscard]] std::uint64_t pick(std::uint64_t count) noexcept {
            SK_ASSERT(count != 0);
            return integer(0, count - 1);
        }

        // Whether an event of probability `threshold` in [0, 1] happens.
        [[nodiscard]] bool chance(double threshold) noexcept {
            return threshold == 1 || (threshold != 0 && unit() < threshold);
        }

      private:
        Words words_;
    };
} // namespace serakki::inline next
