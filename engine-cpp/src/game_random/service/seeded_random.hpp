#pragma once

#include <array>
#include <cstdint>
#include <type_traits>

namespace serakki {
// One world stream, copied only by the outer canonical write. Inner expected
// blocks retain consumed draws when that outer write commits.
class SeededRandom {
  public:
    using Words = std::array<std::uint32_t, 4>;
    explicit SeededRandom(Words words);
    [[nodiscard]] Words words() const noexcept { return words_; }
    [[nodiscard]] std::uint32_t next_u32() noexcept;
    [[nodiscard]] double next_f64() noexcept;
    [[nodiscard]] std::uint64_t next_integer(std::uint64_t min, std::uint64_t max,
                                             bool half_open = false);
    [[nodiscard]] double next_between(double min, double max) noexcept;
    friend bool operator==(const SeededRandom &, const SeededRandom &) = default;

  private:
    Words words_;
};
static_assert(sizeof(SeededRandom) == 16);
static_assert(std::is_trivially_copyable_v<SeededRandom>);
} // namespace serakki
